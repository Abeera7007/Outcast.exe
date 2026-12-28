import { FormEvent, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom';
import { io } from 'socket.io-client';
import { api, BASE, Person, Post } from './api';
import { Profile } from './Profile';
import './index.css';

const fail = (e: Error) => alert(e.message);

function Auth() {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError('');
    try {
      const s = await api<{ token: string; user: Person }>(`/auth/${signup ? 'register' : 'login'}`, 'POST', Object.fromEntries(new FormData(e.currentTarget)));
      sessionStorage.token = s.token; sessionStorage.user = JSON.stringify(s.user); location.assign('/');
    } catch (x) { setError((x as Error).message); }
  }
  return <main className="mx-auto max-w-sm p-6 pt-20">
    <h1 className="text-4xl font-black">outcast.exe</h1><p className="mb-6">Normal is overrated</p>
    <form onSubmit={submit} className="card">
      {signup && <><input name="name" placeholder="Name" required /><input name="username" placeholder="Username" required /></>}
      <input name="email" type="email" placeholder="Email" required />
      <input name="password" type="password" placeholder="Password" minLength={8} required />
      {error && <p role="alert" className="text-red-300">{error}</p>}
      <button className="btn w-full">{signup ? 'Create account' : 'Log in'}</button>
      <button type="button" className="underline" onClick={() => setSignup(!signup)}>{signup ? 'I have an account' : 'Create a new account'}</button>
    </form>
  </main>;
}

function useLive<T>(path: string, tick: number, initial: T) {
  const [data, set] = useState<T>(initial);
  const load = useCallback(() => { api<T>(path).then(set).catch(fail); }, [path]);
  useEffect(load, [load, tick]);
  return [data, load] as const;
}

export function Feed({ tick, user, author }: { tick: number; user: Person; author?: string }) {
  const [page, setPage] = useState(1);
  const [posts, load] = useLive<Post[]>(`/posts?page=${page}${author ? `&author=${author}` : ''}`, tick, []);
  const [busy, setBusy] = useState(false);
  const act = (p: Promise<unknown>) => p.then(load).catch(fail);
  async function publish(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; setBusy(true);
    await act(api('/posts', 'POST', new FormData(form)).then(() => form.reset()));
    setBusy(false);
  }
  return <>
    {!author && <form onSubmit={publish} className="card">
      <textarea name="text" placeholder="Share something" />
      <input type="file" name="media" multiple accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" />
      <div className="flex gap-2"><select name="visibility" defaultValue="friends"><option value="public">Everyone</option><option value="friends">Friends</option><option value="private">Only me</option></select>
        <button className="btn" disabled={busy}>{busy ? 'Posting…' : 'Post'}</button></div>
    </form>}
    {!posts.length && <p>No posts here yet. Share one or add friends.</p>}
    {posts.map(p => <article key={p._id} className="card">
      <header><NavLink to={`/u/${p.author._id}`} className="font-bold">{p.author.name}</NavLink> <small>@{p.author.username}, {new Date(p.createdAt).toLocaleString()}</small></header>
      <p className="whitespace-pre-wrap">{p.text}</p>
      {p.media.map(m => m.type === 'video' ? <video key={m.url} src={BASE + m.url} controls className="w-full" /> : <img key={m.url} src={BASE + m.url} alt="" className="w-full rounded" />)}
      <div className="flex gap-4">
        <button onClick={() => act(api(`/posts/${p._id}/like`, 'POST'))}>{p.likes.includes(user._id) ? '♥' : '♡'} {p.likes.length}</button>
        {p.author._id === user._id && <button onClick={() => act(api(`/posts/${p._id}`, 'DELETE'))}>Delete</button>}
      </div>
      {p.comments.map(c => <p key={c._id} className="text-sm"><b>{c.author.name}</b> {c.text}</p>)}
      <form onSubmit={e => { e.preventDefault(); const f = e.currentTarget; act(api(`/posts/${p._id}/comments`, 'POST', Object.fromEntries(new FormData(f))).then(() => f.reset())); }}>
        <input name="text" placeholder="Write a comment and press Enter" required />
      </form>
    </article>)}
    <div className="flex gap-3"><button className="btn" disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</button><button className="btn" disabled={posts.length < 10} onClick={() => setPage(page + 1)}>Older</button></div>
  </>;
}

type People = { users: Person[]; friends: Person[]; requests: { _id: string; from: Person }[]; allowRequests: boolean; isPrivate?: boolean };
function Friends({ tick }: { tick: number }) {
  const [q, setQ] = useState('');
  const [d, load] = useLive<People>(`/people?q=${encodeURIComponent(q)}`, tick, { users: [], friends: [], requests: [], allowRequests: true });
  const act = (p: Promise<unknown>) => p.then(load).catch(fail);
  const friendIds = d.friends.map(f => f._id);
  return <>
    <label className="card flex items-center gap-2"><input type="checkbox" className="!w-auto" checked={d.allowRequests} onChange={e => act(api('/settings', 'PATCH', { allowRequests: e.target.checked }))} />Let people send me friend requests</label>
    <label className="card flex items-center gap-2"><input type="checkbox" className="!w-auto" checked={!!d.isPrivate} onChange={e => act(api('/settings', 'PATCH', { isPrivate: e.target.checked }))} />Private account (only friends see my profile and posts)</label>
    {d.requests.map(r => <div key={r._id} className="card">{r.from.name} wants to be friends
      <div className="flex gap-2"><button className="btn" onClick={() => act(api(`/requests/${r._id}/accept`, 'POST'))}>Accept</button><button onClick={() => act(api(`/requests/${r._id}/reject`, 'POST'))}>Reject</button></div></div>)}
    <input placeholder="Search by name or username" value={q} onChange={e => setQ(e.target.value)} />
    {d.users.map(u => <div key={u._id} className="card !flex justify-between"><NavLink to={`/u/${u._id}`}>{u.name} <small>@{u.username}</small></NavLink>
      {friendIds.includes(u._id) ? <button onClick={() => act(api(`/friends/${u._id}`, 'DELETE'))}>Remove friend</button>
        : <button className="btn" onClick={() => act(api(`/friends/${u._id}/request`, 'POST'))}>Add friend</button>}</div>)}
  </>;
}

type Note = { _id: string; text: string; read: boolean; createdAt: string; from: { name: string } };
function Notes({ tick, onRead }: { tick: number; onRead: () => void }) {
  const [notes, load] = useLive<Note[]>('/notifications', tick, []);
  return <><button className="btn" onClick={() => api('/notifications/read', 'POST').then(() => { load(); onRead(); }).catch(fail)}>Mark all as read</button>
    {!notes.length && <p>Nothing new yet.</p>}
    {notes.map(n => <NavLink key={n._id} to={n.text.includes('friend') ? '/friends' : '/'} className={`card block ${n.read ? 'opacity-60' : ''}`}>{n.text} from {n.from.name}<br /><small>{new Date(n.createdAt).toLocaleString()}</small></NavLink>)}</>;
}

function Shell({ user }: { user: Person }) {
  const [tick, setTick] = useState(0);
  const [toast, setToast] = useState('');
  const [unread, setUnread] = useState(0);
  useEffect(() => { api<Note[]>('/notifications').then(n => setUnread(n.filter(x => !x.read).length)).catch(() => { sessionStorage.clear(); location.reload(); }); }, [tick]);
  useEffect(() => {
    const s = io(BASE, { auth: { token: sessionStorage.token } });
    const bump = () => setTick(t => t + 1);
    s.on('connect', bump).on('feed', bump).on('notify', (t: string) => { setToast(t); bump(); });
    return () => { s.disconnect(); };
  }, []);
  const link = ({ isActive }: { isActive: boolean }) => `rounded-md px-3 py-2 ${isActive ? 'bg-[#48465f]' : 'hover:bg-[#3b3a50]'}`;
  return <div className="min-h-screen md:flex">
    <nav className="flex flex-wrap gap-1 bg-[#1c1b28] p-3 md:w-60 md:flex-col">
      <b className="px-3 py-2 text-2xl text-[#f0a848]">outcast.exe<small className="block text-xs">Normal is overrated</small></b>
      <NavLink to="/" end className={link}># feed</NavLink><NavLink to="/friends" className={link}># friends</NavLink><NavLink to={`/u/${user._id}`} className={link}># my profile</NavLink>
      <NavLink to="/notifications" className={link}># notifications {unread > 0 && `(${unread})`}</NavLink>
      <button className="px-3 py-2 text-left md:mt-auto" onClick={() => { sessionStorage.clear(); location.assign('/'); }}>Log out @{user.username}</button>
    </nav>
    <main className="mx-auto w-full max-w-2xl space-y-4 p-4">
      <Routes>
        <Route path="/" element={<Feed tick={tick} user={user} />} />
        <Route path="/friends" element={<Friends tick={tick} />} />
        <Route path="/notifications" element={<Notes tick={tick} onRead={() => setUnread(0)} />} />
        <Route path="/u/:id" element={<Profile tick={tick} user={user} />} />
        <Route path="*" element={<p>Page not found.</p>} />
      </Routes>
    </main>
    {toast && <button role="status" onClick={() => setToast('')} className="btn fixed bottom-4 right-4">{toast} ✕</button>}
  </div>;
}

createRoot(document.getElementById('root')!).render(<BrowserRouter>{sessionStorage.token ? <Shell user={JSON.parse(sessionStorage.user)} /> : <Auth />}</BrowserRouter>);
