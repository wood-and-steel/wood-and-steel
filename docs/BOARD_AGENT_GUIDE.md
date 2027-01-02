# Board App — Agent Implementation Guide

**Audience:** AI agents writing production or test code for the playtest board at `/board`.
**Purpose:** Where the board's code lives, the invariants it must keep, and how to change it safely.
Design history and decisions: [BOARD_APP_PLAN.md](archived/BOARD_APP_PLAN.md) and [BOARD_APP_PHASE_2_PLAN.md](archived/BOARD_APP_PHASE_2_PLAN.md) (archived).

The board is a shared, playtest-only digital copy of the physical map board and player boards: player track, engine and Railyard tokens, Hubs, independent railroads, and each player's money, engine types, cargo, and upgrades. It runs on one shared screen or several synced browsers. Money, engine types, cargo, upgrades, and (in games that record it) track are read from `G` (players set them in the player app); the board shows them read-only.

---

## Behavioral Contracts

| Invariant | Description |
|-----------|-------------|
| **Read-only toward the game** | The board never calls moves (`stores/gameActions`, `stores/moves`) or `saveGameState`. It reads `G`/`ctx` and hydrates the existing `useGameStore`; only the app changes `G`/`ctx`. Enforced by `boardIsolation.test.ts`. |
| **Isolated** | All board-only code lives in `src/board/`; map drawing shared with the player app lives in `src/map/` (see Shared map code). The main app imports nothing from it except two lazy imports in `src/app/App.tsx`: `BoardApp` behind `__INCLUDE_BOARD__`, and the dev-only `/board/edit-paths` page behind `import.meta.env.DEV`. Deleting `src/board/` and those branches leaves the app working. Enforced by `boardIsolation.test.ts`. |
| **Not in production builds** | `__INCLUDE_BOARD__` is true only in `development`, `test`, and `board` modes. `npm run build` must contain no board code; `npm run check:board-build` verifies it. |
| **Board-only state is separate** | Engine positions, the independent-railroad snapshot, hand-drawn track, and the city of a Railyard bought before `G` recorded it live in `boardStore` and the `board_states` table, never in `G`/`ctx`. `board_states` still has `engineTypes`, `cargo`, and `upgrades` fields from before they moved to `G`; nothing writes them, and the bots' `buildWorld` overwrites them from `G`. |
| **Recorded track comes from `G`** | When players have `PlayerProps.track`, the board draws it straight from `G` and nobody draws by hand. `BoardState.track` is never shown for those players and never used to correct `G`. See [Track](#track). |
| **Every edit is an op** | Edits are serializable `BoardOp`s applied by pure functions in `boardOps.ts`. Ops must stay **re-appliable**: after a save conflict the same op is applied to fresh state from another screen. |
| **Silent rules** | No rule enforcement or rule warnings. Rules only inform defaults (e.g. the current player claims). The route popover does guard against slips: a claimed route's owner is locked, and removing all tracks takes a second click to confirm. |
| **Board errors stay local** | If `board_states` is missing or a save fails, the board shows a banner; the game view (indie routes, hubs, top bar) keeps working. |

---

## File Reference

All paths under `src/board/` unless noted.

| Path | Role |
|------|------|
| `BoardApp.tsx` | Entry (`/board?game=CODE`): game picker, `BoardView` (wires sync, map, chrome, popover, token drag). |
| `useBoardGameSync.ts` | Read-only `G`/`ctx` load + realtime, hydrating `useGameStore`. |
| `useBoardStateSync.ts` | Opens board state when the game is live, seeds it, runs acquisition reconciliation on every `G` change, and dispatches `startTurn` when a play-phase turn starts (only where track is drawn by hand). |
| `boardOps.ts` | `BoardState` shape, `BoardOp` union, pure ops, `applyBoardOp`, `normalizeBoardState`. |
| `boardStore.ts` | Zustand store: `confirmed` (last saved state + `updatedAt`), `pending` ops, derived `board`, `status`, `error`. |
| `boardSync.ts` | Session controller: `openBoard`, `closeBoard`, `trySeedBoard`, `dispatchBoardOp` (optimistic apply, queued conditional saves, conflict reload + re-apply, 5 attempts). |
| `boardStateAdapter.ts` | `BoardStateAdapter` (the generic JSON row adapter) pointed at `board_states`, `getBoardStateAdapter` / `setBoardStateAdapter`. |
| `botNarration.ts`, `useBotNarration.ts` | Playtest bots' narration in their tray cards: reads `bot_states` (read-only, realtime) and works out each bot's last turn and whether the host's app is running it ([BOT_PLAN.md](BOT_PLAN.md)). |
| `jsonRowAdapter.ts` | One JSON row per game code in a Supabase table: conditional saves on `updated_at`, realtime. Also used by playtest bots for `bot_states` ([BOT_PLAN.md](BOT_PLAN.md)). |
| `memoryBoardStateAdapter.testHelper.ts` | In-memory adapter for tests (conditional saves, realtime, `beforeSave` hook to simulate another screen). |
| `recordedTrack.ts` | `recordsTrack(G)`, whether the game records track, and `shownTrack(drawn, G)`, the track to draw (see [Track](#track)). |
| `boardSeed.ts` | First-open seeding from `G`: starting routes, empty trays, indie snapshot. |
| `boardAcquisitions.ts` | `findAcquirer`, `reconcileOp`: converts acquired indie railroads to track. |
| `boardPlayers.ts` | Player display data (play order, light/dark shades), `formatPhase`. |
| `BoardMap.tsx` | The SVG map and all its layers; route click handling (`onRouteClick` is null in games that record track, and routes aren't clickable). |
| `BoardChrome.tsx` | Top bar. |
| `PlayerTrays.tsx` | Right column with one card per player: money, engine rows (token, type, cargo, distance), unplaced Railyard, the player's unfulfilled private and claimed market contracts (marked "(M)"), and a tag per upgrade owned (Hub, Railyard and Regional Office included; labels from `src/rules/upgradeLabels.ts`, shared with the player app's Home; nothing shown with none). Money, engines, cargo, upgrades, and contracts are read from `G`. |
| `playerBoardData.ts` | Re-exports `src/rules/playerBoard.ts`: static engine, upgrade, and commodity-group data from the rules; `engineDistance` and formatting helpers. Shared with the player app. |
| `useBoardPopover.ts` | Shared popover placement and dismissal (Escape, outside press). Used by `RoutePopover`. |
| `RoutePopover.tsx` | Only where track is drawn by hand. Owner / Parallel / Remove all tracks popover for a route. Owner can only be set while the route is unclaimed; Parallel toggles any other player. |
| `TrackPurchasePopup.tsx`, `useTrackPurchases.ts`, `trackPurchases.ts` | Only where track is drawn by hand. Track-buying pop-up (see below): the current human player's track added this turn, priced with `src/rules/track.ts`. |
| `tokens.ts`, `useTokenDrag.ts`, `TokenIcon.tsx` | Token identity and layout, pointer-event drag and drop, tray icons and drag ghost. |
| `useZoomPan.ts` | Scroll-container zoom (50–400%, fit width = 100%) and drag-to-pan. |
| `src/map/routePaths.ts`, `src/data/cityPoints.ts` | Generated board geometry in board pixels (6660×4173; `docs/map-board-full.jpg` is resampled to that size). Regenerate with `scripts/trace-routes.py`; fix by hand at `/board/edit-paths` (dev only). Shared with the player app (see Shared map code below). |
| `src/map/trackPaths.ts` | Route polylines trimmed at city circles and offset for parallel owners. Used for both player track and indie routes. |
| `src/map/MapRoutes.tsx` | `MapRoutes` (indie route strokes) and `getIndieRouteOwners`, shared with the round report's mini maps. |
| `supabase/board_states.sql` | Table, anon RLS policies, realtime publication. Applied by hand in the Supabase dashboard. |
| `assets/map-board.webp` | Background art with city names, generated by `scripts/make-board-webp.py`. Board only: `check-board-build` rejects the string `map-board`. |
| `src/shared/styles/board.css` | All board styles. UI text is sans serif (`--board-font-ui`, set on `.boardApp`); the few classes that keep the game's serif set `var(--font-body)` themselves. Imported only by `BoardApp.tsx` (not `index.css`), so it ships in the board chunk. |
| `scripts/check-board-build.mjs` | Scans `dist/` for board code; see `npm run check:board-build`. |

### Shared map code (`src/map/`)

Map drawing that both the board and the player app's round report use lives in `src/map/`, not here, because the main app may not import `src/board/`.

- **Direction:** the board imports from `src/map/`; `src/map/` imports nothing from `src/board/` or `src/bots/`, and nothing that writes game state. `mapIsolation.test.ts` enforces both.
- **What's there:** route paths and their editor format (`routePaths.ts`, `pathData.ts`), trimmed and offset track geometry (`trackPaths.ts`), indie route strokes (`MapRoutes.tsx`), the round report's crops (`miniMap.ts`), and the report's art without city names (`assets/map-plain.webp`, made by `scripts/make-board-webp.py --plain` from `docs/map-plain-full.jpg`).
- **Styles:** `src/shared/styles/map.css`, loaded by `index.css`, so the board gets it too. Board-only styles stay in `board.css`.
- **Keep board-only code here.** Player track, tokens, hubs, popovers and anything that reads `board_states` stay in `src/board/`.

---

## Data Flow

```
games row ──realtime──▶ useBoardGameSync ──▶ useGameStore { G, ctx }   (read-only)
                                                   │
                                                   ▼
                                    useBoardStateSync: seed / reconcileOp
                                                   │ BoardOp
user click / drag ──────────────────────▶ dispatchBoardOp ──▶ boardStore.pending ──▶ board (rendered)
                                                   │
                                                   ▼  save(state, expected updatedAt)
board_states row ◀──── conflict? reload, re-apply op, retry ────┘
        │
        └──realtime──▶ boardStore.confirmed (only if newer)
```

- **Status:** `loading` → `unseeded` (no row; waits until the phase is past `setup`) or `ready`; `error` on load/seed failure. Edits are ignored unless `ready`.
- **Saves:** one op at a time, conditional on the row's `updated_at` (insert if no row). Save errors drop pending ops, roll the display back, and set `error`.
- **Acquisitions:** `reconcileIndependentRailroads` converts only railroads still in the snapshot it is applied to, then replaces the snapshot. That makes it idempotent across screens. `findAcquirer` goes by recorded track where there is some, and by active cities where there isn't.

---

## Track

There are two kinds of game. `recordsTrack(G)` tells them apart: any player with a `track`, even an empty one.

| | Records track (`PlayerProps.track`) | Older games |
|---|---|---|
| What the board draws | Each player's `track` from `G`, worked out on every render by `shownTrack` | `BoardState.track` |
| How track gets there | `buyTrack`, acquisitions, Undo and playtest corrections in the player app | Drawn by hand, seeding, and `reconcileIndependentRailroads` |
| Clicking a route | Nothing; hovering still shows its length and owners | Claims it, or opens `RoutePopover` |
| Track-buying pop-up | None: the player app prices and charges for track | Shown |

- **Nothing is copied from `G` to the board**, so there's no second copy to fall behind, and removals need no handling. Track shows before the board row is seeded, and when it fails to load.
- **Parallel owners** are in `G.players` order. `G` doesn't record who built first, and a fixed order puts each line in the same place on every screen. The board draws every owner; the limit of 3 tracks (`MAX_TRACKS_PER_ROUTE`) is checked when track is bought, or here when it's drawn by hand.
- **`BoardState.track` still changes in games that record track:** seeding adds starting routes, bots dispatch `claimRoute`, and acquisitions are reconciled. It can be wrong or out of date there, and that's harmless. The bots replace it with `G`'s track too (`applyRecordedTrack` in `src/bots/engine/world.ts`). Which track came with a railroad rather than being built is in `G` too (`PlayerProps.acquiredTrack`), so `BoardState.acquiredTrack` matters only in older games.

---

## Player Tracking

`BoardApp` lays out `.boardMain` as a row: the map viewport takes the remaining width and `PlayerTrays` is a fixed-width column (`--board-trays-width`) that scrolls when its cards don't fit. Dropping a token anywhere on the column returns it to its tray.

Slot `0` is the light token and slot `1` the dark token, as in `engines`.

```ts
engineTypes: Record<string, [EngineTypeId | null, EngineTypeId | null]>; // null = no engine
cargo: Record<string, [string | null, string | null]>;                   // commodity key; null = empty
upgrades: Record<string, UpgradeId[]>;                                   // upgrades bought
```

- **Read through the helpers.** A player with no `engineTypes` entry has a John Bull on the light token. That default is applied by `playerEngineTypes` and `setEngineType`, not at seeding, so read with `playerEngineTypes` and `playerCargo` instead of indexing the records.
- **Ops set absolute values and touch one slot or one upgrade.** A toggle would flip back when re-applied after a conflict, and writing a whole pair would overwrite another screen's edit to the other slot.
- **Clearing an engine clears that slot's cargo.** Changing to another engine type keeps it.
- **Service Yard is display only.** `engineDistance` adds 1 for a Consolidation or later, and nothing limits how far a token moves.
- Hub, Railyard, and Regional Office purchases are not tracked here. A Railyard whose city is in `G` is drawn there and can't be dragged (`recordedRailyards`).
- A bankrupt player's sold track disappears by itself, since track is drawn from `G`. An engine in a city it cut off has to be moved by hand, except a bot's. The printed board has no Regional Office spaces, so the board app doesn't show Regional Offices; the player app tracks them.

---

## Track-Buying Pop-up

In games where track is drawn by hand: while a human player draws track in the play phase, a pop-up in the map's top-right corner lists each Segment they added this turn, its price, and the total. It is display only: it charges nothing.

- **Added this turn:** `BoardState.turnStart` holds the track as it was when the turn started. The first screen to see a new turn (`ctx.turn`, `ctx.playOrderPos`, `ctx.currentPlayer`) dispatches `startTurn`; it ignores the turn already remembered or an earlier one, so a lagging screen can't overwrite it. A route counts when the current player is on it now and wasn't at turn start. Routes from an acquired Independent Railroad are added to `turnStart.track` too, so they don't count.
- **Price:** `trackPrice` in `src/rules/track.ts`, shared with the bots: printed price, parallel surcharge by how many other players were on the route at turn start, Hub discount from the player's Hub now. The note reads `(parallel)`, `(hub)` or `(parallel + hub)`.
- **Who:** only the current player's color, never for bots (players in `bot_states`).
- **Order:** the order this screen saw the routes drawn; after a reload, board order.
- **Placement:** absolute in `.boardMapArea`, in the map's top-right corner at a fixed size (smallest text 13px); it doesn't zoom with the map. It ignores pointer events, so routes under it stay clickable.

---

## Rendering Layers (bottom to top)

1. Background art (`<image>`, WebP stretched over the full viewBox)
2. Indie routes (black, trimmed at cities)
3. Player track (casing + player-color stroke per owner; primary at slot 0, parallels at ±1, ±2; slot 0 is left free when an indie also owns the route)
4. Hub rings
5. Route hit areas (invisible wide strokes; click, hover, tooltip)
6. Snap-target ring and tokens. These sit **above** the hit areas so tokens stay grabbable where routes meet at a city.

SVG coordinates and colors are attributes, never style objects. The HTML overlays placed at screen coordinates (`RoutePopover`, `TokenGhost`) are positioned with CSS custom properties set from a ref, not inline `style={}`.

---

## Implementing Changes

- **New kind of edit:** add a variant to `BoardOp` and a pure function in `boardOps.ts`, wire it into `applyBoardOp`, and dispatch with `dispatchBoardOp`. Make sure re-applying it to someone else's newer state does the right thing.
- **New field in `BoardState`:** add it to the interface, `emptyBoardState`, `normalizeBoardState` (tolerate old rows that lack it), and seeding if needed. Bump `BOARD_STATE_VERSION` for any field an already-open tab must not lose: `normalizeBoardState` rebuilds state field by field, so a stale tab would drop the unknown field on its next save. Older boards refuse newer rows and ask for a reload.
- **New thing shown from `G`:** read it in `BoardMap`/`BoardChrome`/`PlayerTrays` from `useGameStore`. Never write it back.
- **Schema change to the table:** edit `supabase/board_states.sql` so it stays safe to re-run, and tell Jeff to apply it.

---

## Test Code Reference

| File | Covers |
|------|--------|
| `recordedTrack.test.ts` | Which games record track; recorded track over drawn track, parallel owners |
| `boardOps.test.ts` | Every op, replay, normalization, version 1 rows |
| `src/rules/playerBoard.test.ts` | Engine, upgrade, and commodity-group data; `engineDistance` |
| `boardSeed.test.ts` | Starting-route seeding, setup gating, mid-game ambiguity |
| `boardAcquisitions.test.ts` | Acquirer choice, diff, growth, idempotence |
| `boardSync.test.ts` | Load, seed, queued saves, conflict re-apply, realtime (incl. stale), errors, two-screen acquisition and player tracking |
| `boardStateAdapter.test.ts` | Supabase adapter with a fake client: conditional insert/update, conflicts, missing-table error, realtime |
| `tokens.test.ts`, `src/map/trackPaths.test.ts`, `src/map/geometry.test.ts` | Token layout and snapping; track geometry; route paths and city points agree |
| `edit-paths/routePathsFile.test.ts` | `routePaths.ts` on disk matches what the editor and `trace-routes.py` write |
| `BoardApp.test.tsx` | Integration through `App`: picker, rendering, recorded track (driven by the real moves: purchases, Undo, corrections, acquisitions), seeding, click-claim, popover, token drag (stubbed layout + `PointerEvent`), player board from `G` (engines, cargo, money, upgrades), acquisitions, zoom, error banner |
| `boardIsolation.test.ts`, `src/map/mapIsolation.test.ts` | Read-only and isolation guards, for the board and for the shared map code |

Tests must call `setBoardStateAdapter(new MemoryBoardStateAdapter())` (and `setStorageAdapter` for games). Vitest loads `.env`, so a test that renders the board without them would talk to the real Supabase project.
