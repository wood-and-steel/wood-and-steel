# Track buying plan

Buy track changes from typing an amount to choosing the segments. The app prices them, takes the money, and records them, so it knows each player's exact network.

Prototype: [track-buying-prototype/index.html](track-buying-prototype/index.html) (published copy: <https://claude.ai/artifact/1ZUDbTtT3re645Uu5zZnnh>). To try the local copy, run `npm start` and open `/docs/track-buying-prototype/index.html`.

This plan covers the core player app. Bots, the board app and the other docs follow, and bots must be done before release (see [Release](#release)).

## Decisions

From the design review (2026-12-23 to 2026-12-25). These replace "players never report track" and "no track cost calculator" in [PLAYER_APP_REDESIGN_PLAN.md](PLAYER_APP_REDESIGN_PLAN.md).

- **Destination first.** The player picks a city, then a route to it. Tapping a map and building city by city were tried and not chosen.
- **A player's own cities are destinations too.** Picking one shows the new routes into it, so a player can join two cities they already have.
- **A plan holds one purchase:** 2 segments, or 3 with an Employment Office.
- **The plan stays until the player discards it.** Closing the sheet, taking a loan, Undo and End Turn all keep it.
- **The app doesn't stop a second purchase in a turn.** Each purchase gets the full limit; the table enforces once a turn.
- **Contracts and railroad growth stay on active cities.** Building track doesn't add active cities. Moving them to the real network is a later, separately tested step.
- **Independent railroads skip segments any player has built.** This answers Q19 in [EDITOR_NOTES.md](rulebook/EDITOR_NOTES.md). Growth only avoids segments that touch, or are one segment from, a player's active cities, so it could take track built farther out with no delivery there yet.
- **New games only.** Games already started keep typing an amount.

Assumed, not yet confirmed:

- Plans are private and saved on the player's device. They don't follow the player to another device.
- Players can plan during other players' turns.
- When the board changes under a plan, the plan shows what changed. It never changes its route by itself.

## Data

Two new fields on `PlayerProps` (`src/stores/gameStore.ts`):

| Field | Type | Notes |
|---|---|---|
| `track` | `string[]`, optional | Route keys from `src/data/routes.ts`, in the order gained. Includes the starting segment and acquired railroads' segments. Absent in games started before this. |
| `acquiredTrack` | `string[]`, optional | The segments in `track` that came with an acquired railroad. Bots use it to tell whether anyone has *built* to the West Coast. Absent when there are none. |

- `newPlayerProps` starts `track` at `[]`. `normalizePlayerProps` drops unknown and repeated keys, and leaves it absent when the save has none. That absence is how the app recognizes an older game, so it must not be defaulted to `[]`.
- Undo needs no work: it restores all of `G`.
- Network cities, parallel track and prices are worked out from `track` when needed, never stored.

## Rules: `src/rules/network.ts` (new)

Pure functions, with no stores or React, next to `trackPrice` in `track.ts`:

- `buildStateFor(players, railroads, playerID)`: gathers what the functions below need. Null when the game doesn't record track.
- `networkCities(track)`: the cities a player's segments touch.
- `buildLimit(upgrades)`: 2 or 3, from the constants in `rulesData.ts`.
- `routesTo(city, …)`: every way to reach a city within the segments left, with prices. Segments can't be the player's own, already planned, an independent railroad's, or full (3 tracks). A route stops at the first network city it meets. Cheapest first; for a city already in the network, direct segments come before detours.
- `destinations(…)`: the reachable cities, with distance, lowest price and number of routes.
- `buildOrder(…)`: puts segments in an order they can be built, and says which don't connect.
- `trackPurchase(…)`: checks a set of segments and prices it. Returns the segments in an order they can be built, each one's price, and the total, or the reason it's refused.

The sheet and the move both use `trackPurchase`, so the price shown is the price charged.

## Moves

| Move | Change |
|---|---|
| `buyTrack(segments)` (new) | Refuses unknown, repeated or already owned segments, more than the limit, a railroad's segment, segments that don't connect, or a total over the player's cash. Otherwise takes the money, adds to `track`, and logs one line under the existing `LEDGER_LABELS.paidForTrack`. |
| `generateStartingContract` | Also records the starting segment. |
| `acquireIndependentRailroad` | Also adds the railroad's segments to `track` and `acquiredTrack`, skipping any the player already has. |
| `setPlayerBoard` | Also accepts `track`, for playtest corrections. |
| `payForTrack` | Unchanged. Only older games use it, for players and bots. |

Adding a move makes two bot tests fail on purpose. `buyTrack` needs a line in `src/bots/rules/coverage.ts`, then `npm run bots:ack-rules`. Neither changes how bots play.

## Railroad growth

`growIndependentRailroads` (`src/independentRailroads.ts`) leaves every player's `track` out of the segments it passes to `growthCandidates`. The occupancy figures that set how much railroads grow still use the unfiltered set, so the growth odds don't change.

## The saved plan: `src/hooks/useTrackPlan.ts` (new)

Saved in `localStorage` per game and player, following `useRoundReport.ts`, and working without storage. It can't go in `G`: a player planning off turn would overwrite the current player's moves, and Undo would wipe the plan.

It stores the segments, the price of each when added, and the destination each was for. Each time `G` changes, the plan is compared with the board:

| What changed | What the plan shows |
|---|---|
| Another player built on a planned segment | The old price crossed out, and the new one |
| A railroad took a planned segment | That it's now part of that railroad, with a link to other routes to the same city |
| Others' tracks filled a planned segment | That it now has 3 tracks, with a link to other routes to the same city |
| The player already has the segment (they acquired a railroad) | Nothing; the segment leaves the plan |
| A planned segment no longer connects | That it no longer connects, with the same link |

Other routes replace what was planned to that city only when the player adds one. The rest of the plan stays, as far as the purchase has room.

Segments the player owns are hidden from the plan rather than deleted. So a plan disappears when it's bought, and comes back if the player presses Undo, together with anything planned since. If that's more than one purchase allows, the plan says so and the player removes some. When the turn ends, the hook forgets them.

## Screens

`BuyTrackSheet.tsx` (new) replaces `PayForTrackView` when the player has `track`:

1. **Where to?** Contract destinations first, then new cities by distance, then "Already in your network". Each row shows the lowest price, how far short the player is, and the number of routes.
2. **Routes to [city].** A map preview above the list. Five routes, then "Show all". Skipped when there's one route.
3. **Buy track.** Map, segments with notes (Mountain, Parallel, Hub), total, cash before and after. Then Add another destination, Buy, and Discard plan.

- It opens on step 3 when there's a plan, otherwise step 1.
- The Buy track row in Actions shows the plan's size and price.
- Off turn, a **Plan track** button beside "[Name]'s turn" opens the same sheet with Buy disabled. `Board.tsx` closes turn sheets when the turn changes; this one stays open, as Buy engine does, so a plan in progress isn't interrupted when the player's turn starts.
- `TrackMap.tsx` (new) is the map preview: scrollable, with a button for two zoom levels, and pinching for anything between or a little closer. Choosing another route pans to it, or jumps if it's more than a map view away. It draws through `src/map/`, where `MapTrack.tsx` (new) draws player and planned track.

## Stages

Each stage leaves the app working and its tests passing.

1. **Record the network.** *(Built 2026-12-25 on `claude/record-player-track`.)* The `track` field, `network.ts`, the move changes, and the railroad growth filter. Nothing visible changes.
   - Test: every refusal in `buyTrack`; prices for parallel, mountain and Hub segments; Undo; saves with and without `track`; railroads never growing onto a player's segment.
2. **Buy track sheet.** *(Built 2026-12-25 on the same branch.)* The three steps and the map, with the plan held in memory.
   - Test: each step; short of cash; joining two of your own cities; older games still get the typed amount.
3. **Saved plan.** *(Built 2026-12-25 on the same branch.)* `useTrackPlan`, the changed-board messages, and Plan track off turn.
   - Test: reload, loan, Undo, End Turn, two games on one device, blocked storage, and each row of the table above.
4. **Playtest corrections.** *(Built 2026-12-27 on the same branch.)* Add or remove a player's segments in the playtest edit dialog. It doesn't change cash or active cities (corrected separately in the same dialog), and segments needn't connect, so any mismatch with the table can be fixed.
   - Test: adding, removing, track bought while the dialog is open, and older games not offering it.

## Release

Merging to `main` deploys, so this waited on a branch until bots recorded their track. Without that, players would be charged the normal price beside a bot's track instead of the parallel one.

*(Built 2026-12-25 on the same branch.)* Bots buy with `buyTrack` and read everyone's track from `G`, so they work out the price the app charges, whatever has been drawn on the board. In older games they still use `payForTrack` and the board's track. Railroads now also skip what bots have built, so tournament results from before this aren't exactly comparable.

## Afterward

- **Board app.** *(Built 2026-12-27.)* The board draws track from `G`, so it can't disagree with the game, and there's no drawing by hand: clicking a route does nothing, and the track-buying pop-up is gone, since the player app prices track. Older games keep both. See [BOARD_AGENT_GUIDE.md](BOARD_AGENT_GUIDE.md#track).
- **Docs.** *(Done 2026-12-27.)* The rulebook (including that railroads skip players' segments, which closed Q19, and that acquired track counts as parallel), `RULES_AGENT_GUIDE.md`, `GAME_DATA_SCHEMA.md`, and `AGENTS.md`. Nothing in the quick reference about track needed to change.
- **Checks the network makes possible:** railroads you can reach, a Hub city in your network, the Regional Office's 5 cities, the West Coast bonus, and the most-routes tiebreaker. *(The Commodities Exchange's suppliers: built 2026-12-30.)*
- **Contracts on the real network:** compare with active cities in a bot tournament first. Ask before running it.
- **Remove `payForTrack`** and the typed form once no older games are in use.
