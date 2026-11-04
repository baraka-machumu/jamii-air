# Jamii Air

A photo-sharing social app for East Africa. One repository with three apps:

```
jamii-air/
├── backend/   NestJS API + worker + database procedures
├── mobile/    Expo / React Native app (iOS + Android)
├── admin/     React + Vite admin portal
├── scripts/   Dev helpers (dev-phone.bat: run the stack for testing on a phone)
└── docs/      Requirements, design and implementation plan
```

The apps share no code. They talk only over the HTTP API (`/api/v1`). `mobile/` and `admin/` generate their API types from the backend's OpenAPI spec.

## Getting started

```bash
cd backend
npm install
cp .env.example .env        # replace every change-me
npm run infra:up            # PostgreSQL, Redis, MinIO, Mailpit in Docker
npm run db:migrate && npm run db:generate
npm run start:dev           # API on http://localhost:3000 (docs: /api/v1/docs)
npm run build && node dist/worker.js                   # worker: media, push, maintenance (reads .env too)
```

Details, tests and scripts are in [backend/README.md](backend/README.md).

```bash
cd mobile
npm install
npx expo start              # details in mobile/README.md
```

Testing on a phone (Windows): double-click `scripts\dev-phone.bat`. It starts the API, worker and Expo dev server on the laptop's current Wi-Fi address; see [mobile/README.md](mobile/README.md).

See [docs/00-README.md](docs/00-README.md) for the document set and [docs/06-implementation-plan.md](docs/06-implementation-plan.md) for the roadmap. **Status (2026-11-04):** Phases 1–4 are done and R1 runs on UAT. The app is being redesigned as **Kidili** ([tracker](docs/backlog/kidili.md)): the new brand and navigation, The Ocean (vertical video), the Baraza look, **Stories** (24 hours) and **one-to-one Chat** (live over Socket.IO, with message requests) are built through every layer; all of it runs on UAT and the phone since 2026-11-04, waiting for device checks. Udaku rooms and Shops are next; production is on hold.
