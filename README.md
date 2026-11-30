# Frontend MVP

```powershell
# backend
npm install
npm run typecheck
npm test
npx tsx src/server.ts

# frontend (in a second terminal)
cd frontend
npm install
npm start
```

The Angular standalone frontend uses Signals, HttpClient, Router, responsive SCSS and a custom dark Path of Exile inspired visual system. Development requests under `/api` are proxied to `http://localhost:3000`.

The recommendation engine validates inputs, normalizes DPS/EHP/life/Maximum Hit Taken before scoring, uses percentage point deltas for resistances/block/hit chance, keeps unpriced recommendations separate, preserves equipment metadata, isolates candidate failures, applies combat configuration through the PoB adapter, and exposes cancellable local jobs at `/api/recommendations/jobs`.

## Altered files

See `GPT/` for a flat copy of every changed file.

## Engine health and recommendation jobs

`GET /api/health` reports backend availability, Docker availability, the configured PoB image, the configured PoB directory, and the effective read-only engine configuration. The `engine` field is `ready` only when all required local resources are detected; it does not claim that a calculation has been executed.

Recommendation jobs expose `processed`, `total`, `failed`, and `skipped` counters. Cancelling a running job requests cancellation and leaves the job running until the active PoB operation finishes. Clients must avoid overlapping polls and stop polling when the page is destroyed.
