import { Schema, model, Types } from 'mongoose';
const ref = (r: string) => ({ type: Schema.Types.ObjectId, ref: r, required: true });
const ts = { timestamps: true };

export const User = model('User', new Schema({
  name: { type: String, required: true },
  username: { type: String, required: true, unique: true, lowercase: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, required: true, select: false },
  friends: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  bio: { type: String, default: '' }, location: { type: String, default: '' }, website: { type: String, default: '' },
  avatar: String, cover: String,
  isPrivate: { type: Boolean, default: false },
  blocked: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  allowRequests: { type: Boolean, default: true },
}, ts));

const post = new Schema({
  author: ref('User'), text: { type: String, default: '', maxlength: 3000 },
  media: [{ url: String, type: { type: String } }],
  visibility: { type: String, enum: ['public', 'friends', 'private'], default: 'friends' },
  likes: [{ type: Schema.Types.ObjectId, ref: 'User' }],
}, ts);
post.index({ author: 1, createdAt: -1 });
export const Post = model('Post', post);

export const Comment = model('Comment', new Schema({
  post: { ...ref('Post'), index: true }, author: ref('User'),
  text: { type: String, required: true, maxlength: 1000 },
}, ts));

export const FriendRequest = model('FriendRequest', new Schema({
  from: ref('User'), to: ref('User'), pair: { type: String, unique: true },
}, ts));

export const Notification = model('Notification', new Schema({
  to: { ...ref('User'), index: true }, from: ref('User'), text: String,
  read: { type: Boolean, default: false },
}, ts));
export type Id = Types.ObjectId | string;
