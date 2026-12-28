export const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';
export async function api<T = void>(path: string, method = 'GET', body?: object): Promise<T> {
  const form = body instanceof FormData;
  const r = await fetch(`${BASE}/api${path}`, {
    method, body: form ? body : body && JSON.stringify(body),
    headers: { Authorization: `Bearer ${sessionStorage.token ?? ''}`, ...(!form && { 'Content-Type': 'application/json' }) },
  });
  const data = r.status === 204 || r.status === 201 && !r.headers.get('content-type')?.includes('json') ? undefined : await r.json();
  if (!r.ok) throw new Error(data?.error ?? 'Request failed');
  return data as T;
}
export type Person = { _id: string; name: string; username: string };
export type Post = { _id: string; author: Person; text: string; visibility: string; createdAt: string; likes: string[]; media: { url: string; type: string }[]; comments: { _id: string; text: string; author: { name: string } }[] };
