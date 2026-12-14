# DartCounter Pro

Multiplayer darts scorer for friends: X01 & Cricket matches, league/cup tournaments, informal play sessions, and stats — backed by Firebase Auth + Firestore.

## Stack

- **React 19** + TypeScript + Vite
- **Firebase** Auth (email/password) & Firestore
- **PWA** (`vite-plugin-pwa`)
- **Recharts** for stats charts
- **Vitest** for domain/unit tests

## Features

- Live X01 / Cricket scoring (bust rules, checkout suggestions, rematch)
- Vs-bot practice with configurable average bands
- Friends: request / accept / remove
- Tournaments: league or cup (groups → knockout), standings, seeding by recent form
- Sessions: fixed roster for a night of play, with aggregated player + pair stats
- Stats: overview, head-to-head (wins + last 5 encounters on the pair doc), tournaments, sessions
- Firestore read-conscious design: monthly W/L, H2H, session, and tournament aggregates instead of full history scans on every screen

## Run locally

**Prerequisites:** Node.js 20+

1. Clone and install:

```bash
npm install
```

2. Create a Firebase project (Auth email/password + Firestore). Copy rules/indexes:

```bash
cp .env.example .env.local
# fill VITE_FIREBASE_* from Firebase Console → Project settings
```

3. Deploy rules & indexes (with the Firebase CLI logged into that project):

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

4. Start the app:

```bash
npm run dev
```

5. Tests:

```bash
npm test
```

## Project layout

| Path | Role |
|------|------|
| `components/screens/` | App screens (lobby, stats, tournament, friends, settings, …) |
| `components/game/` | Live match UI (X01 tabs / all-in-one / per-turn, Cricket, scoreboards) |
| `components/ui/` | Shared UI primitives (`Button`, PWA update prompt, …) |
| `context/` | Auth + game/session/tournament state |
| `utils/` | Scoring, standings, H2H/session/wl aggregates, bot play |
| `data/` | Static data (e.g. checkout variations) |
| `lib/` | Small shared helpers (`cn`) |
| `firestore.rules` | Security rules |
| `firestore.indexes.json` | Composite indexes (matches / tournaments / sessions) |

## Security notes (before you open the repo / invite users)

- **Do not commit** `.env` / `.env.local`. Client Firebase keys in a Vite app are visible in the browser by design; protection is **Auth + Firestore rules**, not hiding the API key.
- Signup is open email/password. Anyone with an account can **read** authenticated collections (matches, users profiles, etc.). Treat this as a small trusted-friends app, or add invite-only / App Check before wide public use.
- Match / tournament / session **writes** are limited to participants (or super-admins). H2H writes require the caller to be one of the pair.
- Aggregate fields on `users/{uid}` (`wlByMonth`, `tournamentResults`, `botStats`) can be updated by any signed-in client so match-end can update all participants — acceptable for a private circle; tighten with Cloud Functions if you need stronger guarantees.
- For a public demo, prefer a **separate Firebase project** with seed data, not your personal production DB.

## License

Private / portfolio use unless you add an explicit license.
