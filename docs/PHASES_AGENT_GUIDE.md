# Phases Implementation

**For AI agents:** This doc is the source of truth for the game’s phase system. When changing phase behavior, phase transitions, or phase-specific UI, update the relevant files listed below and keep this doc in sync.

---

## Quick reference: where phase code lives

| Concern | File | What to change |
|--------|------|----------------|
| Phase definitions, `endIf`, `onEnd`, `next`, turn hooks | `src/stores/phaseConfig.ts` | Add/edit phase entries; `PhaseConfigEntry` |
| Phase transition (when to run `endIf`, persist) | `src/stores/phaseManager.ts` | Rarely; uses `phaseConfig` |
| Turn end (e.g. grow indies) | `src/stores/events.ts` | Calls `executeTurnOnEnd(ctx.phase, G, ctx)`, then `checkPhaseTransition` (play → bankruptcy or game-end) |
| Which moves are allowed in which phase | `src/stores/moveValidation.js` | `MOVES_BY_PHASE` |
| Move implementation + phase checks + `checkPhaseTransition` | `src/stores/gameActions.js` | Per-move `ctx.phase` checks; call `checkPhaseTransition` after state-changing moves |
| Moves wiring consumed by UI | `src/stores/moves.js` | Ensure new/changed moves are exposed via `createMoves` |
| Initial phase | `src/utils/gameManager.ts` (`createNewGame` always starts in `waiting_for_players`); `src/stores/gameStore.ts` (store default ctx) | Default `ctx.phase` |
| Phase-dependent app routing (lobby/waiting/game board) | `src/app/App.js` | `waiting_for_players` branch and BYOD transitions |
| Provider path from UI to moves/state | `src/providers/GameProvider.js`, `src/hooks/useGame.js` | Verify phase/move changes are reachable by components |
| Phase in UI (setup vs play controls, end-of-game sheet) | `src/Board.tsx`, `src/components/PlayerToolbar.tsx`, `src/components/EndOfGameSheet.tsx` | `currentPhase`, `isGameEnd` |
| Setup: starting city pairs + “Choose Starting Cities” | `src/components/PlayerBoard.js` | `STARTING_CITY_PAIRS`, setup-only UI |
| BYOD waiting screen and start-game transition | `src/app/App.js`, `src/components/WaitingForPlayersScreen.js` | `waiting_for_players` handling |
| Phase in serialization/persistence | `src/utils/stateSerialization.js`, storage adapters | Ensure `ctx.phase` is read/written |
| Phase transition and phase state tests | `src/utils/gameManager.test.js` | Tests for `checkPhaseTransition` and phase in saved state |

---

## Phase structure (overview)

Phases are defined in `src/stores/phaseConfig.ts`. Each phase has:

- **`next`**: Phase ID to transition to when `endIf` is true, or a function of `{G, ctx}` that returns it (`play` and `bankruptcy` each have two ways on).
- **`endIf`**: `(params) => boolean`. When true, phase ends and transition to `next` runs.
- **`onEnd`**: Optional hook run when the phase ends (before switching to `next`).
- **`turn.onEnd`**: Optional hook run at the end of each turn (e.g. end-of-round logic).

Phase transitions are triggered by **`checkPhaseTransition(G, ctx)`** in `src/stores/phaseManager.ts`. Most state-changing actions call it after updates, and `events.endTurn` calls it after the turn advances (without persisting; it saves right after). A condition that depends on turn progression, like the end of the game, belongs in the turn-end path: set a flag in `turn.onEnd` and test it in `endIf`, as `play` does with `G.gameEndReached`, so a mid-turn check can't end the phase early.

---

## Phase definitions

### 1. `waiting_for_players` (BYOD only)

- **Purpose:** Players join; host starts the game. Every new game starts here.
- **Flow:** `endIf` is true when `G.byodGameStarted === true`. Then transition to `setup`.
- **Where:** `phaseConfig.ts`; start-game flow in `App.js` and `WaitingForPlayersScreen.js`.

### 2. Setup phase (`setup`)

- **Purpose:** Each player chooses starting cities and receives one private contract.
- **Flow:**
  - Players take turns selecting from available starting city pairs.
  - On selection, a starting contract is generated (see “Starting contracts” below); turn advances.
  - Phase ends when all players have at least one private contract (`endIf` in `phaseConfig.ts`).
- **Starting city pairs** (exactly 5; order in UI is defined in code):
  1. Montreal & Quebec City  
  2. Boston & Portland ME  
  3. New York & Philadelphia  
  4. Norfolk & Raleigh  
  5. Charleston & Savannah  

  Defined in `src/data/startingRoutes.ts` as `STARTING_CITY_PAIRS`. Current behavior keeps all five buttons visible and disables already-chosen pairs.
- **Independent railroads** are placed when the host starts the game, before anyone chooses, so players can choose by where they are. The start-of-game report (`setupReport`, `RoundReportSheet`) opens on every device as setup starts; the starting cities sheet waits until it's closed. The report doesn't open again when setup ends, but the round label reopens it.
- **UI:** “Phase: Setup”; starting-city selector and “Choose Starting Cities” (no manual “End Turn” and no market contract button). Railroads are acquired from the Actions sheet, which only opens in `play`; move validation blocks `acquireIndependentRailroad` outside `play` as well.
- **Moves allowed:** Only `generateStartingContract` (see `MOVES_BY_PHASE` in `moveValidation.js`).

### 3. Play phase (`play`)

- **Purpose:** Main game; all normal actions.
- **Flow:** Turn-based play; after the last player’s turn, `turn.onEnd` ends the round (e.g. `growIndependentRailroads`). If debt service left anyone bankrupt with track to sell (`playersSelling`), the game moves to `bankruptcy`. Otherwise, if a player has `GAME_END_TIES` (40) or more ties so far (`tiesSoFar`: from contracts, less 5 for each bankruptcy), it has set `G.gameEndReached`, `endIf` becomes true, and `events.endTurn` moves the game to `game-end`.
- **UI:** “Phase: Play”; full UI including “End Turn”, market contracts, independent railroads, manual contract input.
- **Moves allowed:** Listed in `MOVES_BY_PHASE.play` in `moveValidation.js` (e.g. `generatePrivateContract`, `generateMarketContract`, `fillMarketTableau`, `addContract`, `toggleContractFulfilled`, `deleteContract`, `acquireIndependentRailroad`, `endTurn`).

### 4. Bankruptcy (`bankruptcy`)

- **Purpose:** Players who couldn't pay debt service choose track to sell, between rounds. See [RULES_AGENT_GUIDE.md](RULES_AGENT_GUIDE.md#bankruptcy).
- **Flow:** Entered from `play` when a round ends with a player whose charge in `G.roundReport.debtService` has a `shortfall` and no `sold`. `ctx` is already on the next round and its first player, but their turn hasn't started: the Undo snapshot is taken when play resumes, and nothing here sets `hasMovedThisTurn`. Several players can sell at the same time. When the last one has, it goes on to `game-end` if `G.gameEndReached`, else back to `play`.
- **UI:** The bankrupt player gets `BankruptcySheet.tsx`, which can't be closed, and the Round Report after it. Everyone else has the Round Report, and a turn strip that says who the game is waiting for. Nobody is shown as current.
- **Moves allowed:** `sellTrack` and `setPlayerBoard` (Edit playtest can skip the sale of a player who has left). `sellTrack` is the only move made by someone other than the current player.
- **Bots:** `BotRunner` sells for bankrupt bots on the host's device (`runner/runSale.ts`).

### 5. Game end (`game-end`)

- **Purpose:** The game is over; final scores.
- **Flow:** Entered from `play`, or from `bankruptcy`, at the end of a round in which a player reached `GAME_END_TIES`. Nothing moves on from it (`next` is itself, `endIf` is false).
- **UI:** Home stays, read-only. No player is shown as current. The end of the game opens on its own when the game ends or a device opens an ended game, and the toolbar's round label (“Game ended”) reopens it. It shows the winner and final scores (`EndOfGameSheet.tsx`, scores from `src/rules/finalScore.ts`). The turn strip holds only Go to Lobby.
- **Moves allowed:** None (nobody has a turn). Bots don't play in it (`BOT_PHASES`).

---

## Starting contracts

There is no separate “starting” contract type. The function that generates a starting contract (e.g. `generateStartingContract` in `gameActions.js`) uses different business logic, but the stored contract is a normal private contract (`type: 'private'`). Setup phase completion is based on “each player has at least one private contract,” not a special type.

---

## Agent checklist: changing phase behavior

Use this when adding phases, changing transitions, or updating phase-specific logic.

1. **Add or edit a phase**
   - In `src/stores/phaseConfig.ts`: add/update the phase key, `next`, `endIf`, `onEnd`, and `turn.onEnd`.
   - If the phase is reachable from another phase, ensure that phase’s `next` points to it (or that you add a new transition path).

2. **Allow a move in a phase**
   - In `src/stores/moveValidation.js`: add the move name to `MOVES_BY_PHASE[phaseName]`.
   - In `src/stores/gameActions.js`: ensure the move’s implementation does not block that phase (remove or adjust any `ctx.phase !== 'play'`-style checks that would disallow the move in the new phase).

3. **Trigger phase transition after a move**
   - In `src/stores/gameActions.js`: after updating `G`/ctx for that move, call `checkPhaseTransition(G, ctx)` (and persist if needed; phaseManager already persists when a game code exists).

4. **Phase-specific UI**
   - **Board layout / end-of-game sheet:** `src/Board.tsx` — use `currentPhase` (from `ctx.phase`) to branch (e.g. the end-of-game sheet) and pass `currentPhase` to PlayerToolbar and PlayerBoard.
   - **Starting cities / setup-only UI:** `src/components/PlayerBoard.js` — use `currentPhase === 'setup'` and `STARTING_CITY_PAIRS`; current behavior disables chosen pairs (does not remove them).

5. **New phase in types**
   - If you add a new phase ID, update any TypeScript or JSDoc types that enumerate phases (e.g. `'play' | 'setup' | 'bankruptcy' | 'game-end'` in `Board.tsx` and `GamePhase` in `PlayerToolbar.tsx` / `PlayerBoard.tsx`) to include the new phase where applicable.

6. **Tests**
   - In `src/utils/gameManager.test.js`: adjust or add tests for phase transitions and for `ctx.phase` in saved state when you change transition logic or add phases.
   - If transition checks move (for example into turn-end flow), add/adjust tests for that path too.

7. **Docs**
   - Update this file: add the phase to “Phase definitions,” update “Quick reference” if new files or responsibilities appear.

---

## Summary

- **Single source of phase structure:** `src/stores/phaseConfig.ts`.
- **Transitions:** `phaseManager.checkPhaseTransition`; called from `gameActions.js` after relevant moves.
- **Moves per phase:** `moveValidation.js` → `MOVES_BY_PHASE`; enforce in `gameActions.js`.
- **UI:** `Board.tsx` (phase branching, end-of-game sheet), `PlayerToolbar.tsx` (round label, turn strip), `NavBar.tsx` (game menu), `PlayerBoard.tsx` (setup city pairs and setup-only controls).
- When in doubt, search for `ctx.phase`, `currentPhase`, and phase names (`'setup'`, `'play'`, `'bankruptcy'`, `'game-end'`, `'waiting_for_players'`) to find all call sites.
