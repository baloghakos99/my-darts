<!-- Auto-generated guidance for AI coding agents working on this repo -->
# Guidance for AI coding agents working on `my-darts`

This file contains focused, actionable information to help an AI agent be productive immediately in this codebase.

**Architecture & Big Picture**
- **UI**: React + Vite single-page app. Entry point: `index.tsx` → `App.tsx` which wraps the app with `GameProvider` from `context/GameContext.tsx`.
- **State**: Global game logic and persistence live in `context/GameContext.tsx`. UI components read/write via `useGame()` (e.g. `components/GameScreen.tsx`, `SetupScreen.tsx`).
- **Data flow**: `GameContext` keeps live `players`, `matchHistory`, and `tournamentHistory` from Firestore via `onSnapshot`. Active, in-progress matches are kept in local React state and mirrored to `localStorage` under `darts_active_match` / `darts_active_tournament`.
- **Scoring/Rules**: Core game rules are implemented in `utils/scoring.ts`. Key functions: `checkX01Bust`, `calculateX01Remaining`, `processCricketHit`. Use these for any logic touching scores.

**Key files & responsibilities**
- `context/GameContext.tsx`: single source of truth for starting matches/tournaments, advancing turns, saving matches to Firestore, and updating player statistics.
- `utils/scoring.ts`: contains X01 and Cricket logic and constants (`CRICKET_NUMBERS`). Bulls are encoded as `value: 25` with `multiplier: 2` for DB (50).
- `components/GameScreen.tsx`: input keypad, display logic, visual state for busts/turn-complete, and final match view.
- `types.ts`: canonical types and `GameMode` enum values (`'301'`, `'501'`, `'Cricket'`) and other domain types. Refer to it for exact field names.
- `firebase.ts`: Firebase initialisation (used by `GameContext`); Firestore collections used: `players`, `matches`, `tournaments`.

**Developer workflows / commands**
- Install: `npm install` (root).
- Dev server: `npm run dev` (Vite). Build and preview: `npm run build` / `npm run preview`.
- There are no unit tests configured in the repo; use the browser to exercise gameplay flows.

**Project-specific conventions & patterns**
- Active matches are local-first: `activeMatch` is kept in React state and persisted to `localStorage` until the match is finished, then the final `MatchSummary` is written to Firestore (`matches` collection).
- Firestore operations use `addDoc`, `updateDoc`, `deleteDoc` and real-time listeners (`onSnapshot`). When modifying remote data, mirror the same shapes stored in `types.ts`.
- Undo/replay semantics: `Match.turnStartPlayers` is a snapshot used when computing bust/undo. When you change turn logic, update snapshots consistently.
- UI disables inputs when `currentTurnHits.length >= 3` or a bust is detected (see `GameScreen.tsx` for the exact checks).

**Integration points & gotchas**
- Firebase: `GameContext` assumes a configured Firestore `db` export from `firebase.ts`. Collections used: `players`, `matches`, `tournaments`.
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
