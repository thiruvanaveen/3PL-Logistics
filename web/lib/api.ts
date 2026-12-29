export const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

async function post(path: string, body?: unknown) {
  try {
    const res = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return res.ok ? await res.json() : null;
  } catch {
    return null; // API offline: the stream hook shows the connection state
  }
}

export interface Shipment {
  id: number; ref: string; kind: 'load' | 'unload'; party: string; site: string;
  pallets: number; done: number; status: string; createdAt: string;
}

/** JSON request that throws with the server's error message, for pages that show errors inline. */
async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(API + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

export const shipmentsApi = {
  list: () => req<Shipment[]>('GET', '/api/shipments'),
  create: (s: { kind: string; party: string; site: string; pallets: number }) => req<Shipment>('POST', '/api/shipments', s),
  update: (ref: string, s: Partial<Shipment>) => req<Shipment>('PATCH', `/api/shipments/${ref}`, s),
  remove: (ref: string) => req<void>('DELETE', `/api/shipments/${ref}`),
};

/** Warehouse-inside simulation (agent ids look like FL-01, PK-02, PA-01). */
export const whApi = {
  setSpeed: (speed: number) => post('/api/wh/speed', { speed }),
  toggleStop: (id: string) => post(`/api/wh/agents/${id}/stop`),
  toggleCharge: (id: string) => post(`/api/wh/agents/${id}/charge`),
};

export const api = {
  setSpeed: (speed: number) => post('/api/speed', { speed }),
  setSite: (index: number) => post('/api/site', { index }),
  toggleStop: (i: number) => post(`/api/forklifts/${i}/stop`),
  toggleCharge: (i: number) => post(`/api/forklifts/${i}/charge`),
};
