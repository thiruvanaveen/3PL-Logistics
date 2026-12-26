# Yardflow

A live 3D warehouse-yard dashboard: trucks queue on the street, reverse into dock doors, forklifts load and
unload them, and every number on screen comes from a simulation running on an Express server.
The design and code are original to this project.

```
shared/   types + constants used by both sides (DOCK_X, road geometry, DTOs)
server/   Express + TypeScript. Runs the simulation, streams it, takes commands
web/      Next.js 14 (App Router) + React + TypeScript + Three.js
```

## Run it

```bash
npm run install:all     # installs server/ and web/
npm run dev             # API on :4000, web on :3000
```

Open http://localhost:3000. The yard starts live at 1x speed.

Or run the two halves yourself: `npm run dev:server`, then `npm run dev:web`.
For production: `npm run build`, then `npm start --prefix server` and `npm start --prefix web` (the API runs through `tsx`).

## Configuration

| Variable | Where | Default |
| --- | --- | --- |
| `PORT` | server | `4000` |
| `CORS_ORIGIN` | server | `http://localhost:3000` |
| `NEXT_PUBLIC_API_URL` | web (build time) | `http://localhost:4000` |

## How it fits together

- `server/src/sim.ts` is the authoritative simulation: truck state machine, dock doors, gate boom, forklift
  task queues, cars on the cross streets, collision checks. It steps at 20 Hz of wall-clock time, scaled by the speed setting.
- `server/src/index.ts` exposes it:
  - `GET /api/stream`  Server-Sent Events, a full snapshot 10 times a second
  - `GET /api/snapshot`, `GET /api/sites`, `GET /api/health`
  - `POST /api/speed` `{ "speed": 0 | 1 | 2 | 4 }`
  - `POST /api/site` `{ "index": 0..2 }`
  - `POST /api/forklifts/:i/stop` and `/charge` (toggles)
- `web/lib/useYardStream.ts` subscribes to the stream. Every snapshot goes straight to the 3D scene; React state is
  refreshed about 4 times a second for the panels.
- `web/lib/scene/YardScene.ts` interpolates between snapshots so motion stays smooth at 60 fps, poses vehicles, doors, boom
  and pallets, and handles the camera and picking. `world.ts`, `models.ts`, `materials.ts` and `primitives.ts` hold the
  static geometry and are written in a compact untyped style (marked `@ts-nocheck`).
- `web/components/*` are the panels: top bar, KPIs, shipment tracker, docks / forklifts / trucks tabs, forklift panel, speed control.

## Next steps worth doing

The side-rail pages other than Yard (Inventory, Shipments, Dock plan...) are placeholders. The server keeps state in memory, so
a restart resets the yard; swap `Sim` state for a database when you need history.

## Deployment

The website and the API deploy separately.

**API on Render** (`render.yaml`): in Render choose *New > Blueprint*, pick this repo and branch, and set
`CORS_ORIGIN` to the Vercel site address (comma separated; `*` matches preview URLs, e.g.
`https://yardflow.vercel.app,https://yardflow-*.vercel.app`). The API keeps running the simulation in memory,
so it needs an always-on instance; the SQLite database lives on the persistent disk at `/var/data`.

**Website on Vercel**: import the repo, set *Root Directory* to `web` (framework: Next.js), and add the
environment variable `NEXT_PUBLIC_API_URL` = the Render API address (for example
`https://yardflow-api.onrender.com`, no trailing slash). Redeploy after changing it.
