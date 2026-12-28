# For AI Agents (e.g. Cursor)

This file is the entrypoint for AI agents to find project conventions and avoid unnecessary complexity when editing code.

## State map

- **Game state** lives only in Zustand:
  - **`src/stores/gameStore.ts`** — `G` (game state: contracts, players including their cash, debt, track, engines, cargo and upgrades, independent railroads) and `ctx` (phase, currentPlayer, turn, playOrder, etc.). All game and turn state lives here.
  - **`src/stores/lobbyStore.js`** — Lobby mode, selected game code, join form prefill. No other store for lobby or game list.
- **Phase** — Definitions and transition logic live in **`src/stores/phaseConfig.ts`** and **`src/stores/phaseManager.ts`**. Phase is stored in `ctx.phase`; transitions run via `checkPhaseTransition(G, ctx)`. Do not add a separate store or context for phase.
- **Rules** — Rules numbers and pure rules functions (prices, networks and track purchases, debt service, engine purchases, player board data) live in **`src/rules/`**, shared by the player app, the board app, and the bots. Keep it free of stores and React; don't duplicate rules elsewhere.
- **Moves** — Implemented in **`src/stores/gameActions.js`**; which moves are allowed per phase is in **`src/stores/moveValidation.js`** (`MOVES_BY_PHASE`). There is no other source of truth for “allowed moves.”
- **Map drawing** — Route geometry, indie route strokes, and the round report's mini map crops live in **`src/map/`**, shared by the player app and the board app. It only reads game state and imports nothing from `src/board/` or `src/bots/` (`mapIsolation.test.ts`).
- **Persistence** — Game state is persisted via the existing layer (e.g. `stateSerialization.js`, storage adapters). Do not add a second persistence or derivation path for game state.

## Docs to read

- [docs/PHASES_AGENT_GUIDE.md](docs/PHASES_AGENT_GUIDE.md) — Phase system, transitions, where phase code lives
- [docs/LOBBY_AGENT_GUIDE.md](docs/LOBBY_AGENT_GUIDE.md) — Lobby screen, game list, entry/exit behavior
- [docs/BYOD_AGENT_GUIDE.md](docs/BYOD_AGENT_GUIDE.md) — BYOD multiplayer, seat assignment, waiting phase
- [docs/CSS_ARCHITECTURE.md](docs/CSS_ARCHITECTURE.md) — Styling: no inline styles, centralized CSS, BEM, variables
- [docs/rulebook/Wood and Steel Rulebook.md](docs/rulebook/Wood%20and%20Steel%20Rulebook.md) — The game rules (playtest draft)
- [docs/RULES_AGENT_GUIDE.md](docs/RULES_AGENT_GUIDE.md) — What the rulebook doesn't say: what the code enforces or trusts, what isn't built, names in code, changing a rule
- [docs/TS_JS_CONFIG_POLICY.md](docs/TS_JS_CONFIG_POLICY.md) — TypeScript/JS migration, extensionless imports
- [docs/BOARD_AGENT_GUIDE.md](docs/BOARD_AGENT_GUIDE.md) — Playtest board app at `/board` (`src/board/`): read-only toward `G`/`ctx`, own store and table
- [docs/BOT_AGENT_GUIDE.md](docs/BOT_AGENT_GUIDE.md) — Playtest bot players (`src/bots/`): engine, invariants, what to do when the rules change
- [docs/CONTRACT_AGENT_GUIDE.md](docs/CONTRACT_AGENT_GUIDE.md) — Contract generation and values (`src/Contract.ts`): where each step lives, what must keep holding, what to do when you change it
- [docs/TURN_LOG.md](docs/TURN_LOG.md) — Playtest turn log (`src/turnLog/`): a snapshot per player turn, and the report that compares human games with the bots
- [docs/COMMIT_MESSAGE_GUIDE.md](docs/COMMIT_MESSAGE_GUIDE.md) — Commit message style when the user asks for a commit
- When relevant: [docs/CLOUD_STORAGE_TESTING.md](docs/CLOUD_STORAGE_TESTING.md)

## Anti-patterns (avoid these)

**Game state**

- Do not add a separate state store (Redux, another context, or a new Zustand store) for game state, phase, or current player. Use `gameStore` and `phaseConfig.ts` / `phaseManager.ts` only.
  - *Exception:* `src/board/boardStore.ts` (playtest board app, see [docs/BOARD_AGENT_GUIDE.md](docs/BOARD_AGENT_GUIDE.md)) holds board-only state (engine and Railyard positions, and hand-drawn track for games that don't record track in `G`) persisted in its own `board_states` table. It holds no `G`/`ctx` data and never writes `G`/`ctx`.
  - *Exception:* playtest bots ([docs/BOT_PLAN.md](docs/BOT_PLAN.md)) keep bot-private state (cash, debt, plans, narration) in their own `bot_states` table via `src/bots/state/`. It holds no `G`/`ctx` data; bots change `G`/`ctx` only through the existing moves.
  - *Exception:* playtest builds append a snapshot of each player at the end of each turn to the `turn_log` table (`src/turnLog/`, [docs/TURN_LOG.md](docs/TURN_LOG.md)), for comparing human games with the bots. It's a write-only record: nothing reads it back into the game.
  - *Exception:* the track a player plans to buy (`src/hooks/useTrackPlan.ts`, [docs/RULES_AGENT_GUIDE.md](docs/RULES_AGENT_GUIDE.md#recorded-track)) is saved in the device's `localStorage`. It's private, can be made off turn, and must survive Undo, so it can't be in `G`. Only the `buyTrack` move changes `G`.
- Do not duplicate phase or “current phase” in component state; read `ctx.phase` from the store (or via `useGame()` / GameProvider).
- Do not add a second source of truth for “allowed moves”; keep it in `moveValidation.js` (`MOVES_BY_PHASE`) and enforce in `gameActions.js`.
- Do not persist or derive game state from somewhere other than the Zustand store and the existing persistence layer.

**Lobby / BYOD**

- Do not add a separate store or context for lobby mode or selected game; use `lobbyStore` and `gameManager` only.
- Do not add a new place for BYOD metadata or seat assignment; use `gameManager` and the metadata shape in BYOD_AGENT_GUIDE.
- BYOD (one device per player, Supabase storage) is the only game mode. Do not reintroduce a storage-type or game-mode switch (the old Local and Cloud (Hotseat) modes were removed).

**React and styling**

- Do not use inline styles or JavaScript style objects; use CSS classes and `src/shared/styles/index.css` (see [docs/CSS_ARCHITECTURE.md](docs/CSS_ARCHITECTURE.md)).
- Do not introduce new state libraries (e.g. Redux, Jotai) for app or game state; the codebase uses Zustand only.
- Do not over-abstract components (e.g. unnecessary wrappers, a generic “game state context” beyond the existing GameProvider); follow existing patterns in `Board.tsx`, `GameProvider`, and the agent guides.

## Bot tournaments

- Ask the user before running a bot tournament (`npm run bots:tournament`), whatever its size, including the solo benchmark. This holds even where a guide lists a tournament as a step, or a plan includes one: ask when you reach it, and say how many games and players you'd run and why.

## Deploying

- Every update to `main` deploys the playtest build automatically through GitHub Actions (`.github/workflows/deploy.yml`). Merging to main is the deploy; don't run another one by hand afterwards. See [docs/BUILD_AND_RUN.md](docs/BUILD_AND_RUN.md).
- When the user asks for a manual deploy (for example of a branch that isn't on main), run the playtest build: `npm run deploy -- --board`. Use the production build (`npm run deploy`) or `--no-build` only when the user asks for it. A manual deploy replaces what the last automatic one put on the site, until main is next updated.
- Manual deploys run on the user's computer **Pumpkin-Pie**, which has the SSH key for the host; a cloud container does not. From a cloud session, connect to Pumpkin-Pie's `wood-and-steel` folder through Remote Control and run the deploy there.

## File naming / stack

- Use **extensionless imports** (e.g. `from './stores/events'` not `from './stores/events.js'`). See [docs/TS_JS_CONFIG_POLICY.md](docs/TS_JS_CONFIG_POLICY.md).
- TypeScript and JavaScript coexist; key entrypoints include `src/app/App.tsx`, `src/Board.tsx`, `src/providers/GameProvider.tsx`, and store files (mix of `.ts` and `.js`).
