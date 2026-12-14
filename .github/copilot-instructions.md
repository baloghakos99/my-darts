<!-- Auto-generated guidance for AI coding agents working on this repo -->
# Guidance for AI coding agents working on `my-darts`

This file contains focused, actionable information to help an AI agent be productive immediately in this codebase.

**Architecture & Big Picture**
- **UI**: React + Vite single-page app. Entry point: `index.tsx` → `App.tsx` which wraps the app with `GameProvider` from `context/GameContext.tsx`.
- **State**: Global game logic and persistence live in `context/GameContext.tsx`. UI reads/writes via `useGame()` (e.g. `components/game/GameScreenX01*.tsx`, `components/screens/SetupScreen.tsx`).
- **Layout**: `components/screens/` (app screens), `components/game/` (live match UI), `components/ui/` (shared primitives), `utils/` (domain), `data/` (static JSON), `lib/` (helpers).
- **Data flow**: Histories load on demand via `ensureHistoriesLoaded`. Active matches/tournaments/sessions stay in React state and localStorage (`darts_active_*`). Prefer aggregate docs (`h2h`, `wlByMonth`, session `playerStats`) over full collection scans.
- **Scoring/Rules**: Core game rules are in `utils/scoring.ts`. Key functions: `checkX01Bust`, `calculateX01Remaining`, `processCricketHit`.

**Key files & responsibilities**
- `context/GameContext.tsx`: start matches/tournaments/sessions, turns, save matches, update aggregates.
- `utils/scoring.ts`: X01 and Cricket logic (`CRICKET_NUMBERS`). Bulls: `value: 25`, `multiplier: 2` for DB (50).
- `components/game/GameScreenX01Tabs.tsx` / `GameScreenX01AllInOne.tsx` / `GameScreenX01PerTurn.tsx`: X01 input modes from user settings; `GameScreenCricket.tsx` for Cricket.
- `types.ts`: canonical types and `GameMode` values.
- `firebase.ts`: Firebase init; collections: `users`, `matches`, `tournaments`, `sessions`, `h2h`.

**Developer workflows / commands**
- Install: `npm install` (root).
- Dev server: `npm run dev`. Build / preview: `npm run build` / `npm run preview`.
- Tests: `npm test` (Vitest, `utils/**/*.test.ts`).

**Project-specific conventions & patterns**
- Active matches are local-first: `activeMatch` is kept in React state and persisted to `localStorage` until the match is finished, then the final `MatchSummary` is written to Firestore (`matches` collection).
- Firestore operations use `addDoc`, `updateDoc`, `deleteDoc` and real-time listeners (`onSnapshot`). When modifying remote data, mirror the same shapes stored in `types.ts`.
- Undo/replay semantics: `Match.turnStartPlayers` is a snapshot used when computing bust/undo. When you change turn logic, update snapshots consistently.
- UI disables inputs when `currentTurnHits.length >= 3` or a bust is detected (see `components/game/GameScreenX01*.tsx`).

**Integration points & gotchas**
- Firebase: `GameContext` assumes a configured Firestore `db` export from `firebase.ts`. Collections: `users`, `matches`, `tournaments`, `sessions`, `h2h`.
- Local vs remote data: importing data via `importData()` is intentionally disabled to avoid overwriting Firestore — do not add automated imports that write to collections unless the intent is explicit.
- Scoring nuance: For Double-out rules (`checkoutMode === 'Double'`), `checkX01Bust` expects the last hit to have `multiplier === 2` to allow a 0 finish (Bull counts as double because stored as `value:25, multiplier:2`).

**Examples to reference in edits**
- Turn advance and history append: see `nextPlayer()` in `context/GameContext.tsx`.
- Bust evaluation: `checkX01Bust(startScore, hits, checkoutMode)` in `utils/scoring.ts` and used by `addHit()` in `GameContext.tsx`.
- Cricket scoring: `processCricketHit(gameState, playerId, hit, cricketMode)` — note how points are awarded only when not all opponents have closed the number.

**When making changes**
- Preserve `types.ts` shapes; update it first if any domain model changes are required.
- Update `utils/scoring.ts` for any rule changes and add unit tests (recommended) or a small demo page to validate game flows.
- Keep Firestore collection names and fields stable; add migrations and safety checks if you change stored shapes.

If any part of this guidance is unclear or you want more examples (small unit tests, sample payloads for Firestore, or a local debug harness), tell me which area to expand.
