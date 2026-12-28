import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, BASE, Person } from './api';
import { Feed } from './main';

type Info = Person & { avatar?: string; cover?: string; bio?: string; location?: string; website?: string; locked?: boolean; blockedByMe: boolean };

export function Profile({ tick, user }: { tick: number; user: Person }) {
  const { id = '' } = useParams();
  const [p, setP] = useState<Info>();
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const load = useCallback(() => { setError(''); api<Info>(`/users/${id}`).then(setP).catch(e => setError(e.message)); }, [id]);
  useEffect(load, [load, tick]);
  const act = (x: Promise<unknown>) => x.then(load).catch(e => alert(e.message));
  if (error) return <p role="alert">{error}</p>;
  if (!p || p._id !== id) return <p>Loading profile…</p>;
  const own = id === user._id;
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    for (const k of ['avatar', 'cover']) if (!(data.get(k) as File).size) data.delete(k);
    act(api('/profile', 'PATCH', data).then(() => setEditing(false)));
  }
  return <>
    <section className="card">
      {p.cover && <img src={BASE + p.cover} alt="" className="h-40 w-full rounded object-cover" />}
      {p.avatar ? <img src={BASE + p.avatar} alt="" className="h-20 w-20 rounded-full object-cover" /> : <div className="grid h-20 w-20 place-items-center rounded-full bg-[#f0a848] text-3xl text-black">{p.name[0]}</div>}
      <h1 className="text-2xl font-bold">{p.name}</h1><p>@{p.username}</p>
      {p.bio && <p>{p.bio}</p>}
      {p.location && <p>{p.location}</p>}
      {p.website && <a href={p.website} target="_blank" rel="noreferrer" className="underline">{p.website}</a>}
      {p.locked && <p>{p.blockedByMe ? 'You blocked this person.' : 'This account is private.'}</p>}
      {own ? <button className="btn" onClick={() => setEditing(!editing)}>{editing ? 'Cancel' : 'Edit profile'}</button>
        : <div className="flex gap-3">
          {!p.blockedByMe && <button className="btn" onClick={() => act(api(`/friends/${id}/request`, 'POST').then(() => alert('Request sent')))}>Add friend</button>}
          <button onClick={() => act(api(`/users/${id}/block`, p.blockedByMe ? 'DELETE' : 'POST'))}>{p.blockedByMe ? 'Unblock' : 'Block'}</button>
        </div>}
    </section>
    {editing && <form onSubmit={save} className="card">
      <input name="name" defaultValue={p.name} placeholder="Name" required />
      <textarea name="bio" defaultValue={p.bio} placeholder="Bio" maxLength={300} />
      <input name="location" defaultValue={p.location} placeholder="Location" />
      <input name="website" type="url" defaultValue={p.website} placeholder="https://your-site.com" />
      <label className="block">Profile picture<input type="file" name="avatar" accept="image/jpeg,image/png,image/webp" /></label>
      <label className="block">Cover photo<input type="file" name="cover" accept="image/jpeg,image/png,image/webp" /></label>
      <button className="btn">Save profile</button>
    </form>}
    {!p.locked && <Feed key={id} tick={tick} user={user} author={id} />}
  </>;
}
