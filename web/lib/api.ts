export const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

async function post(path: string, body?: unknown) {
  try {
    const res = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return res.ok ? await res.json() : null;
  } catch {
    return null; // API offline: the stream hook shows the connection state
  }
}

export const api = {
  setSpeed: (speed: number) => post('/api/speed', { speed }),
  setSite: (index: number) => post('/api/site', { index }),
  toggleStop: (i: number) => post(`/api/forklifts/${i}/stop`),
  toggleCharge: (i: number) => post(`/api/forklifts/${i}/charge`),
};
