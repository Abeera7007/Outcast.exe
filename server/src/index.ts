import express, { Request, Response, NextFunction } from 'express';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import mongoose, { isValidObjectId } from 'mongoose';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { User, Post, Comment, FriendRequest, Notification, Id } from './models.js';

const { PORT = '4000', MONGO_URI, JWT_SECRET, CLIENT_URL = 'http://localhost:5173' } = process.env;
if (!MONGO_URI || !JWT_SECRET) throw new Error('Set MONGO_URI and JWT_SECRET in server/.env');

const app = express();
const http = createServer(app);
const io = new Server(http, { cors: { origin: CLIENT_URL } });
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }), cors({ origin: CLIENT_URL }), express.json({ limit: '50kb' }));
mkdirSync('uploads', { recursive: true });
app.use('/uploads', express.static('uploads'));

const uid = (token: string) => (jwt.verify(token, JWT_SECRET) as { id: string }).id;
io.use((s, next) => { try { s.data.id = uid(s.handshake.auth.token); next(); } catch { next(new Error('Unauthorized')); } });
io.on('connection', s => s.join(s.data.id));

class Fail extends Error { constructor(public status: number, msg: string) { super(msg); } }
const me = (res: Response): string => res.locals.id;
const auth = (req: Request, res: Response, next: NextFunction) => {
  try { res.locals.id = uid(req.headers.authorization?.slice(7) ?? ''); next(); }
  catch { res.status(401).json({ error: 'Please log in' }); }
};
const id = (v: unknown) => { if (typeof v !== 'string' || !isValidObjectId(v)) throw new Fail(400, 'Invalid id'); return v; };
const isFriend = async (a: Id, b: Id) => !!(await User.exists({ _id: a, friends: b }));
async function hiddenIds(viewer: string) {
  const mine = await User.findById(viewer);
  const by = await User.find({ blocked: viewer }, '_id');
  return [...(mine?.blocked ?? []), ...by.map(u => u._id)].map(String);
}
async function visiblePost(postId: unknown, viewer: string) {
  const p = await Post.findById(id(postId));
  if (!p) throw new Fail(404, 'Post not found');
  const own = String(p.author) === viewer;
  if (!own) {
    const friend = await isFriend(p.author, viewer);
    const locked = await User.exists({ _id: p.author, isPrivate: true });
    if ((await hiddenIds(viewer)).includes(String(p.author)) || p.visibility === 'private' || (!friend && (p.visibility === 'friends' || locked))) throw new Fail(404, 'Post not found');
  }
  return p;
}
async function notify(to: Id, from: string, text: string) {
  if (String(to) === from) return;
  await Notification.create({ to, from, text });
  io.to(String(to)).emit('notify', text);
}
// Sends an empty "something changed" ping; clients refetch through the privacy-checked API.
async function ping(author: Id, visibility: string) {
  if (visibility === 'public') return void io.emit('feed');
  const u = await User.findById(author);
  const rooms = [String(author), ...(visibility === 'friends' ? u?.friends.map(String) ?? [] : [])];
  io.to(rooms).emit('feed');
}
const session = (u: { _id: unknown; name: string; username: string }) => ({
  token: jwt.sign({ id: String(u._id) }, JWT_SECRET, { expiresIn: '1d' }),
  user: { _id: String(u._id), name: u.name, username: u.username },
});

app.use('/api/auth', rateLimit({ windowMs: 15 * 60_000, limit: 30 }));
app.post('/api/auth/register', async (req, res) => {
  const b = z.object({ name: z.string().trim().min(1).max(50), username: z.string().regex(/^\w{3,20}$/, 'Username: 3-20 letters, numbers or _'), email: z.email(), password: z.string().min(8, 'Password needs 8+ characters').max(72) }).parse(req.body);
  res.status(201).json(session(await User.create({ ...b, password: await bcrypt.hash(b.password, 12) })));
});
app.post('/api/auth/login', async (req, res) => {
  const b = z.object({ email: z.string(), password: z.string() }).parse(req.body);
  const u = await User.findOne({ email: b.email.toLowerCase() }).select('+password');
  if (!u || !(await bcrypt.compare(b.password, u.password))) throw new Fail(401, 'Wrong email or password');
  res.json(session(u));
});
app.use('/api', auth);

const ext: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm' };
const upload = multer({
  storage: multer.diskStorage({ destination: 'uploads', filename: (_r, f, cb) => cb(null, `${randomUUID()}.${ext[f.mimetype]}`) }),
  limits: { fileSize: 25 * 1024 * 1024, files: 4 },
  fileFilter: (_r, f, cb) => ext[f.mimetype] ? cb(null, true) : cb(new Fail(400, 'Use JPG, PNG, WEBP, GIF, MP4 or WEBM')),
});

app.get('/api/posts', async (req, res) => {
  const mine = await User.findById(me(res));
  const page = Math.max(1, Number(req.query.page) || 1);
  const hidden = await hiddenIds(me(res));
  const locked = await User.find({ isPrivate: true }, '_id');
  const only = req.query.author ? { author: id(req.query.author) } : {};
  const posts = await Post.find({ $and: [only, { author: { $nin: hidden } }], $or: [
    { author: me(res) },
    { author: { $in: mine?.friends ?? [] }, visibility: { $ne: 'private' } },
    { visibility: 'public', author: { $nin: locked.map(u => u._id) } },
  ] }).sort({ createdAt: -1 }).skip((page - 1) * 10).limit(10).populate('author', 'name username avatar').lean();
  const comments = await Comment.find({ post: { $in: posts.map(p => p._id) }, author: { $nin: hidden } }).populate('author', 'name').lean();
  res.json(posts.map(p => ({ ...p, comments: comments.filter(c => String(c.post) === String(p._id)) })));
});
app.post('/api/posts', upload.array('media', 4), async (req, res) => {
  const b = z.object({ text: z.string().trim().max(3000).default(''), visibility: z.enum(['public', 'friends', 'private']) }).parse(req.body);
  const media = (req.files as Express.Multer.File[]).map(f => ({ url: `/uploads/${f.filename}`, type: f.mimetype.split('/')[0] }));
  if (!b.text && !media.length) throw new Fail(400, 'Write something or attach a file');
  const p = await Post.create({ ...b, media, author: me(res) });
  await ping(p.author, p.visibility);
  res.status(201).json(p);
});
app.delete('/api/posts/:id', async (req, res) => {
  const p = await Post.findOneAndDelete({ _id: id(req.params.id), author: me(res) });
  if (!p) throw new Fail(404, 'Post not found');
  await Comment.deleteMany({ post: p._id });
  await ping(p.author, p.visibility);
  res.sendStatus(204);
});
app.post('/api/posts/:id/like', async (req, res) => {
  const p = await visiblePost(req.params.id, me(res));
  const liked = p.likes.some(l => String(l) === me(res));
  await Post.updateOne({ _id: p._id }, liked ? { $pull: { likes: me(res) } } : { $addToSet: { likes: me(res) } });
  if (!liked) await notify(p.author, me(res), 'Someone liked your post');
  await ping(p.author, p.visibility);
  res.sendStatus(204);
});
app.post('/api/posts/:id/comments', async (req, res) => {
  const p = await visiblePost(req.params.id, me(res));
  const { text } = z.object({ text: z.string().trim().min(1).max(1000) }).parse(req.body);
  await Comment.create({ post: p._id, author: me(res), text });
  await notify(p.author, me(res), 'New comment on your post');
  await ping(p.author, p.visibility);
  res.sendStatus(201);
});

app.get('/api/people', async (req, res) => {
  const q = String(req.query.q ?? '').slice(0, 30).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const mine = await User.findById(me(res)).populate('friends', 'name username');
  const users = await User.find({ _id: { $ne: me(res), $nin: await hiddenIds(me(res)) }, $or: [{ name: new RegExp(q, 'i') }, { username: new RegExp(q, 'i') }] }, 'name username').limit(20);
  const requests = await FriendRequest.find({ to: me(res) }).populate('from', 'name username');
  res.json({ users, requests, friends: mine?.friends ?? [], allowRequests: mine?.allowRequests, isPrivate: mine?.isPrivate });
});
app.post('/api/friends/:id/request', async (req, res) => {
  const to = await User.findById(id(req.params.id));
  if (!to || String(to._id) === me(res) || !to.allowRequests || (await hiddenIds(me(res))).includes(String(to._id))) throw new Fail(403, 'You cannot send this request');
  if (await isFriend(me(res), to._id)) throw new Fail(409, 'You are already friends');
  await FriendRequest.create({ from: me(res), to: to._id, pair: [me(res), String(to._id)].sort().join(':') });
  await notify(to._id, me(res), 'New friend request');
  res.sendStatus(201);
});
app.post('/api/requests/:id/:action', async (req, res) => {
  const r = await FriendRequest.findOneAndDelete({ _id: id(req.params.id), to: me(res) });
  if (!r) throw new Fail(404, 'Request not found');
  if (req.params.action === 'accept') {
    await User.updateOne({ _id: r.from }, { $addToSet: { friends: r.to } });
    await User.updateOne({ _id: r.to }, { $addToSet: { friends: r.from } });
    await notify(r.from, me(res), 'Your friend request was accepted');
  }
  res.sendStatus(204);
});
app.delete('/api/friends/:id', async (req, res) => {
  const other = id(req.params.id);
  await User.updateOne({ _id: me(res) }, { $pull: { friends: other } });
  await User.updateOne({ _id: other }, { $pull: { friends: me(res) } });
  res.sendStatus(204);
});
app.patch('/api/settings', async (req, res) => {
  const b = z.object({ allowRequests: z.boolean(), isPrivate: z.boolean() }).partial().parse(req.body);
  await User.updateOne({ _id: me(res) }, b);
  res.sendStatus(204);
});
app.get('/api/users/:id', async (req, res) => {
  const u = await User.findById(id(req.params.id));
  const viewer = me(res);
  const blockedByMe = !!(await User.exists({ _id: viewer, blocked: req.params.id }));
  if (!u || (!blockedByMe && (await hiddenIds(viewer)).includes(String(u._id)))) throw new Fail(404, 'User not found');
  const base = { _id: String(u._id), name: u.name, username: u.username, avatar: u.avatar, blockedByMe };
  const locked = String(u._id) !== viewer && u.isPrivate && !(await isFriend(u._id, viewer));
  res.json(locked || blockedByMe ? { ...base, locked: true } : { ...base, bio: u.bio, location: u.location, website: u.website, cover: u.cover });
});
app.patch('/api/profile', upload.fields([{ name: 'avatar', maxCount: 1 }, { name: 'cover', maxCount: 1 }]), async (req, res) => {
  const b = z.object({ name: z.string().trim().min(1).max(50), bio: z.string().max(300), location: z.string().max(80), website: z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(200)]) }).parse(req.body);
  const images: Record<string, string> = {};
  for (const [key, [f]] of Object.entries((req.files ?? {}) as Record<string, Express.Multer.File[]>)) {
    if (!f.mimetype.startsWith('image/')) throw new Fail(400, 'Profile and cover must be images');
    images[key] = `/uploads/${f.filename}`;
  }
  await User.updateOne({ _id: me(res) }, { ...b, ...images });
  res.sendStatus(204);
});
app.post('/api/users/:id/block', async (req, res) => {
  const other = id(req.params.id), mine = me(res);
  if (other === mine) throw new Fail(400, 'You cannot block yourself');
  await User.updateOne({ _id: mine }, { $addToSet: { blocked: other }, $pull: { friends: other } });
  await User.updateOne({ _id: other }, { $pull: { friends: mine } });
  const both = { $or: [{ from: mine, to: other }, { from: other, to: mine }] };
  await FriendRequest.deleteMany(both);
  await Notification.deleteMany(both);
  res.sendStatus(204);
});
app.delete('/api/users/:id/block', async (req, res) => {
  await User.updateOne({ _id: me(res) }, { $pull: { blocked: id(req.params.id) } });
  res.sendStatus(204);
});
app.get('/api/notifications', async (_req, res) => { res.json(await Notification.find({ to: me(res) }).sort({ createdAt: -1 }).limit(30).populate('from', 'name')); });
app.post('/api/notifications/read', async (_req, res) => { await Notification.updateMany({ to: me(res) }, { read: true }); res.sendStatus(204); });

app.use((e: any, _req: Request, res: Response, _next: NextFunction) => {
  const status = e instanceof Fail ? e.status : e instanceof z.ZodError || e instanceof multer.MulterError ? 400 : e.code === 11000 ? 409 : 500;
  if (status === 500) console.error(e);
  res.status(status).json({ error: e instanceof z.ZodError ? e.issues[0].message : e.code === 11000 ? 'That already exists' : status === 500 ? 'Server error' : e.message });
});
await mongoose.connect(MONGO_URI);
http.listen(Number(PORT), () => console.log(`API on ${PORT}`));
