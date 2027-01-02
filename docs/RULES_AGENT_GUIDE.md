# Game Rules — Agent Guide

**Audience:** AI agents writing, maintaining, or testing code for the player app, the playtest board app (`/board`), or the playtest bots (`src/bots/`).
**Purpose:** Everything about the rules that the [rulebook](rulebook/Wood%20and%20Steel%20Rulebook.md) doesn't tell you: which rules the code enforces, which it trusts the table for, which aren't built, what the code calls things, and what to touch when a rule changes.

Read the rulebook first. This guide doesn't restate rules; it says where they live and how far the code follows them.

---

## Sources of truth

| Question | Source |
|---|---|
| What are the rules? | [rulebook/Wood and Steel Rulebook.md](rulebook/Wood%20and%20Steel%20Rulebook.md). The [Quick reference](rulebook/Quick%20reference.docx) repeats its numbers. |
| What's still undecided? | The ⚑Q questions in [rulebook/EDITOR_NOTES.md](rulebook/EDITOR_NOTES.md). Don't pick an answer in code without asking Jeff; if code must choose, mark it `DEFAULT` (see [BOT_AGENT_GUIDE.md](BOT_AGENT_GUIDE.md), Rules defaults). |
| What are the numbers? | `src/rules/rulesData.ts` (prices, limits, debt service, bonuses) and `src/rules/playerBoard.ts` (engine and upgrade reference data). Never hard-code a rules number anywhere else. |
| How are contracts valued and generated? | [CONTRACT_AGENT_GUIDE.md](CONTRACT_AGENT_GUIDE.md) and `src/Contract.ts`. |
| What does game state look like? | [GAME_DATA_SCHEMA.md](GAME_DATA_SCHEMA.md) and `src/stores/gameStore.ts`. |
| Why is the player app shaped this way? | [PLAYER_APP_REDESIGN_PLAN.md](PLAYER_APP_REDESIGN_PLAN.md), Decisions, and [TRACK_BUYING_PLAN.md](TRACK_BUYING_PLAN.md) for buying track. |

When the rulebook and the code disagree, don't quietly "fix" either one. The rulebook tells players to play what the app allows during playtest, so a disagreement is a question for Jeff. Known ones are listed under [Gaps](#gaps-between-the-rulebook-and-the-code).

---

## Who tracks what

The game is split between the physical table and software. Most rules bugs come from code that assumes it knows something only the table knows.

| Lives on | What | Code |
|---|---|---|
| The table only | Where engine tokens are, the black independent-railroad lines, which Run Trains moves a player has made this turn | none (the board app keeps a playtest copy) |
| Player app, in `G`/`ctx` | Contracts and the Market; each player's cash, debt, engine types, optional cargo, track (see [Recorded track](#recorded-track)), upgrades, Hub city, Railyard city, Regional Office region, Exchange commodity; active cities; independent railroads; turn, round, play order; the actions the app has seen this turn | `src/stores/` |
| Player's device only | The track a player plans to buy | `src/hooks/useTrackPlan.ts` (`localStorage`) |
| Board app (playtest only) | A digital copy of the table: token positions. It draws track and Railyards from `G`; only track in games that don't record it, and Railyards bought before the app recorded their city, are placed by hand. | `src/board/`, `board_states` table ([BOARD_AGENT_GUIDE.md](BOARD_AGENT_GUIDE.md)) |
| Bots (playtest only) | A bot's plans and narration (its engine positions are on the board app, its track in `G`) | `src/bots/`, `bot_states` table ([BOT_AGENT_GUIDE.md](BOT_AGENT_GUIDE.md)) |

Design principles that follow from this, all decided by the designer:

- **Nothing is recorded twice.** Players buy track by choosing the Segments, and that purchase is the record; there's no separate step to report it. They never report engine positions to the player app. Cargo is optional: a contract must be fulfillable with no cargo recorded. Don't build a flow that needs either as input.
- **The player app knows each player's network, but only Build Track and the Commodities Exchange check it.** It doesn't know where engines are, so it can't check that one can reach a city. It could check that a player qualifies for a Regional Office, Hub or independent railroad, but doesn't yet: it trusts the player ([TRACK_BUYING_PLAN.md](TRACK_BUYING_PLAN.md#afterward)).
- **Cash never goes negative.** A player who can't pay Debt Service pays what they have and sells track for the rest ([Bankruptcy](#bankruptcy)). A move the player can't afford is refused; the Loans button is the way out. Never combine borrowing with a purchase.
- **The app asks before a third action.** Each move that takes a rules action adds to `G.turnActions` (`src/rules/turnActions.ts`; cleared at End Turn, restored by Undo). Once it holds two, a button that would take another action asks the player to confirm with the browser's `confirm` (`src/hooks/useConfirmedMoves.ts`), so a wrong count never blocks anyone. Don't disable buttons on the count, and don't refuse a third action in the moves. All deliveries in a turn count as one Run Trains, so the second engine can still deliver after two actions if one was Run Trains. The Actions button shows the count as bullets, and "Actions this turn" in its sheet lists `G.turnActions`, including Free Actions (`FREE_TURN_ACTIONS`), which don't count: count with `isCounted`, not the array's length. The app can't see Run Trains without a delivery, or anything else done only at the table, so the count can be low. Track bought, or money borrowed or repaid, in several goes is one action while the total fits what one action allows; in games that don't record track, all track paid for in a turn is one Build Track. Once-per-turn limits aren't enforced: a second `buyTrack` always gets the full Segment limit. Free Actions are never counted, nor are the menu's Discard Contract and Draw Private Contract.
- **The app prices track.** The Build track sheet and the `buyTrack` move share `trackPurchase()`, so the price shown is the price charged.
- **Almost everything is public.** Every player's cash, debt, engines, upgrades and held contracts (Private Contracts included) show to everyone; tapping a player opens them (`PlayerSheet.tsx`). Private means only that player may fulfill it, not that it's secret. The only hidden information is the Private Contract offers a player doesn't take and the track they plan to buy.

### The bots

Bots play by the same rules, but they have to do the table's job too, so they enforce what the player app trusts: they model engine positions, movement and connections (`src/bots/engine/`), and record engine positions on the board app. They read everyone's track from `G` and buy it with `buyTrack`. They change `G`/`ctx` only through the same moves a player uses, and read rules numbers from `src/rules/` (`src/bots/engine/rulesData.ts` re-exports `rulesData.ts`). So a rule the player app leaves to the table still needs code in the bots. Two tests tie the bots to the rules: `coverage.test.ts` (every rulebook action and upgrade, and every move, is labeled) and `rulesFingerprint.test.ts` (see [Changing a rule](#changing-a-rule)). Details: [BOT_AGENT_GUIDE.md](BOT_AGENT_GUIDE.md).

### Recorded track

`PlayerProps.track` is the player's exact network: route keys, in the order gained. These change it:

- `generateStartingContract` records the starting Segment.
- `buyTrack` adds the Segments bought.
- `acquireIndependentRailroad` adds the railroad's Segments, and also lists them in `acquiredTrack`. They count toward the West Coast bonus like track the player built. For everyone else they're parallel track, like any other Segment in a player's network, and count toward the limit of 3 tracks on a Segment (`MAX_TRACKS_PER_ROUTE`).
- `setPlayerBoard` corrects it in playtests.

Network cities, parallel track, prices and routes to a city are worked out from it in `src/rules/network.ts` and `track.ts`, never stored.

**Games started before the app recorded track have no `track`.** That absence is how the app recognizes them, so never default it to `[]`. `buildStateFor()` returns null for them; the player types what their track cost, and it's charged with `payForTrack` (to be removed once no such games are in use). Code that reads `track` must handle both.

**The plan isn't game state.** What a player plans to buy is saved per game and player on their device (`useTrackPlan`). It's private, can be made off turn (**Plan track**), and survives closing the sheet, a loan, Undo and End Turn. When the board changes under it, the sheet says what changed and never picks another route itself.

### Active cities

`PlayerProps.activeCities` is what contract generation and railroad growth use for where a player is. It's older than recorded track and still separate from it: building track doesn't add active cities. It holds:

- the two starting cities,
- every destination the player has delivered to (`toggleContractFulfilled`),
- every city of an independent railroad they acquired (`acquireIndependentRailroad`),
- their Hub city (`buyUpgrade('hub', city)`, and the playtest `claimHubCity`),
- cities added by hand in the playtest edit dialog (`setPlayerBoard`), which can also remove any.

Contract generation uses it to pick commodities and destinations near the player. It is **not** the player's network: it misses cities the player has built to but not delivered to. Never use it to decide what a player may legally do; use `track`. Moving contracts to the real network is a possible later step, to be compared in a bot tournament first. Players never see the term.

---

## Terms in code

| Rulebook | Code |
|---|---|
| Segment | A route key such as `"Boston-New York"` in `src/data/routes.ts`; the code calls a Segment a **route**, and they mean the same thing. A route's `length` (1–5) only sets its build price; movement, build limits and Hub/Railyard ranges count routes. |
| Mountain Segment | `mountainous` on the route |
| Region | `RegionCode`: `NW NC NE SW SC SE`. Central = `NC SC` (only the bots use it), Western = `NW SW` (`CENTRAL_REGIONS`, `WESTERN_REGIONS`). `cityRegion()` in `src/rules/regions.ts`. |
| Railroad Ties | "ties". Per contract: `railroadTieValue()`, plus the Commodities Exchange's extra tie (`deliveryTies()`, `earnedTies()` in `src/rules/deliveryTies.ts`; recorded as `exchangeTies` when it's fulfilled); per acquisition: `ACQUISITION_TIES` × `railroadsAcquired`. |
| Engine, light / dark token | `EngineSlot` `0` (light) / `1` (dark). `engines: [EngineTypeId \| null, EngineTypeId \| null]`, `cargo` likewise. |
| Engine level | `engineLevel()`; John Bull = 0, Challenger = 8 |
| Private Contract | `Contract` with `type: 'private'` |
| Starting Private Contract | `type: 'private'`, `subtype: 'starting'`, with the two `startingCities` on the contract so `moneyValue()` can apply the starting contract's minimums (the cheapest track's cost, `cheapestTrackCost`; and `STARTING_BONUS_DISTANCE`, `STARTING_BONUS_VALUE`) without game state. Contracts saved before this have no subtype and get no bonus. |
| Market Contract (open) | `type: 'market'`, `playerID: null`, not fulfilled. The open ones are the tableau (`openMarketContracts()`); it holds one more than the players (`marketTableauSize()`). |
| Claimed Market Contract | `type: 'market'` with `playerID` set |
| Countdown ("3 rounds left") | `roundsLeft` on an open market contract |
| Bankrupt | `bankruptcies` on the player: how many times, each `BANKRUPTCY_TIES` (−5) at once (`tiesSoFar`). One they still have to sell track for: `pendingShortfall()` |
| Upgrade | `UpgradeKey` in `rulesData.ts` (`'service-yard'`, `'hub'`, …). Hub and Regional Office are stored as `hubCity` and `regionalOffice`, not in `upgrades`. Commodities Exchange is `'commodities-exchange'` in `upgrades` plus `exchangeCommodity`. |
| Undo | `undoCurrentTurn()` in `gameStore.ts`; restores `turnStartSnapshot`, which is also saved as `G.turnStart` once the turn has a move, so Undo works after a reload |
| Round | `ctx.round`, starting at 0. Turns are `ctx.turn`. |

---

## Actions and what the code checks

Every rules action, the app control that records it, the move behind it, and how much of the rule the move enforces. "Trusts" means the rule is real but only the table can check it. Moves always act for `ctx.currentPlayer`; the UI only shows them on your turn.

| Rulebook action | Player app | Move(s) | Checks | Trusts the table for |
|---|---|---|---|---|
| Run Trains | Press a contract to fulfill it; pickup and cargo are optional | `toggleContractFulfilled`, `setCargo` | The contract is the player's (a market one must be claimed) | Movement, range, network, taking Run Trains once a turn (so each engine runs at most once), the engine being in the destination with the commodity |
| Build Track | Actions → Build track (off turn, **Plan track** opens it with Buy disabled) | `buyTrack` | Known Segments, not repeated, not already the player's, not an independent railroad's, not already holding 3 tracks; the 2- or 3-Segment limit; that they connect; the price (parallel, Mountain, Hub), within cash | Buying track once a turn; drawing it on the map |
| Build Track, in games that don't record track | Actions → Build track, typing an amount | `payForTrack` | A positive amount, in $1,000s, within cash | Segment prices, parallel and Hub costs, the 3-track limit, connection, the 2- or 3-Segment limit |
| Buy an Engine | Actions → Buy engine | `buyEngine` | At most one level above best (two with a Hub, +$5,000); a trade-in better than the engine it replaces; a second engine on the empty token any engine but the John Bull; no two of the same engine except Challengers (`DUPLICATE_ENGINES_ALLOWED`; only purchases are checked, so an existing pair stays, and Edit playtest can still make one); trade-in value, at most 2 engines, a John Bull is always the engine traded in, cash. Opens the Market on the first Mogul-or-better anyone buys. | Placing a new token on the player's network |
| Buy an Upgrade | Actions → Buy upgrade | `buyUpgrade` | Once each; Service Yard only after anyone owns a Consolidation; Hub city not another player's Hub; Regional Office region not another player's; monopoly commodity not taken and monopolizable, with every supplying city in the network (`suppliersReached`; not checked in games that don't record track); cash | Hub/Railyard city in the network; Regional Office's 5 cities |
| Acquire an Independent Railroad | Actions → Buy independent railroad | `acquireIndependentRailroad` | Price (`$3,000`/route, `$4,000` after any Western delivery), cash. Counts it in `railroadsAcquired` (its tie comes at the end of the game, so the app doesn't show it), adds its Segments to `track` and `acquiredTrack`, and adds its cities to active cities. | That one of its cities is in the player's network |
| Borrow Money | Loans | `borrow` | Multiple of $5,000, up to $25,000 | — |
| Repay Debt | Loans | `repay` | Multiple of $5,000, up to $25,000, debt ≥ $20,000, never below $15,000, cash | — |
| Discard and Draw a New Contract | Actions → Discard and draw new contract | `replacePrivateContract` (bots: `deleteContract` + `addContract`) | — | — |
| Go First Next Round | Actions → Go first next round | `goFirstNextRound` | Nobody has taken it this round | — |

Free actions:

| Rulebook | Move | Notes |
|---|---|---|
| Pick up a Commodity | `setCargo` (optional) | The app doesn't know where engines are, so it can't check a pickup. |
| Claim a Market Contract | `claimMarketContract` | Checks Mogul or better and one claimed contract at a time; stops its countdown and deals a replacement. Optionally records cargo. Doesn't check that the commodity was picked up. |
| Record Cargo | `setCargo` | Cleared automatically on delivery when it matches. |
| Undo | `undoCurrentTurn` | Restores the whole turn, including the money log. |

When a private contract is fulfilled, the app shows offers from `generatePrivateContractOffers()` and the chosen one is added with `addContract`.

### Upgrades in the app

The app records each upgrade and its cash; most effects happen on the table.

| Upgrade | Effect the app applies | Effect left to the table |
|---|---|---|
| Service Yard | — | +1 range |
| Upgraded Stations | +$3,000 per delivery (`deliveryBreakdown`) | — |
| Hub | +1 private offer; the Hub city's own destination weight is raised by its neighbors' values (`weightedRandomCity` → `valueOfCity(…, { isHubCity: true })`), but the neighbors' weights are unchanged; engine skip in `enginePurchaseOptions`; the track discount (`trackPrice`) | — |
| Timetable | — | Keeps moving after a delivery |
| Roundhouse | — | The relay (the second engine's meeting move has no route limit) |
| Employment Office | 3 Segments per `buyTrack` (`buildLimit`) | — |
| Railyard | Records its city (`railyardCity`), which a bankruptcy can't cut off; contract generation ignores Railyards. One bought before the app recorded the city has none until Edit playtest sets it, and isn't protected. | Supplies nearby commodities |
| Regional Office | +1 private offer naming a commodity from its region; +2 ties on the final scores | — |
| Commodities Exchange | Records the commodity and keeps it exclusive; the first non-Regional-Office private offer uses it with its `monopolyChance` (40/50/60% for up to 4/5/6 supplying cities) when it can; 1 extra tie for each delivery of the commodity, shown as "2 + 1"; monopoly ties on the final scores (`MONOPOLY_TIES`, set for each commodity); requires connecting to every supplier, in games that record track | — |

The Mountain and Challenger 1⅓× bonus is in `deliveryBreakdown`. When the player's two engines would pay differently, the delivery receipt asks which engine delivered (`deliveringEngineMatters`).

---

## Turns, rounds and phases

Phases are `waiting_for_players` → `setup` → `play` → `game-end`, with `bankruptcy` between rounds when someone has to sell track (`src/stores/phaseConfig.ts`; see [PHASES_AGENT_GUIDE.md](PHASES_AGENT_GUIDE.md)). Setup ends when every player has a private contract. Play ends when a round ends with a player at `GAME_END_TIES` (step 6 below); no moves are allowed in `game-end`.

`endTurn` (`src/stores/events.ts`) runs the phase's `turn.onEnd`, moves to the next player in `ctx.playOrder`, clears the turn's money log, and takes the next Undo snapshot. When the last player in order ends their turn, the `play` phase's hook ends the round, in this order:

1. Market countdowns tick, expired contracts are replaced, and maybe one new countdown starts (`advanceMarketExpirations`; chance and guarantee constants in `Contract.ts` and `marketExpiration.ts`). This does nothing until the Market has opened.
2. Independent railroads grow (`growIndependentRailroads`), except at the first round end, which only sets `ctx.round` to 1. They never take a mountainous route of length 4 or more, or a route in any player's `track`. How much they grow is worked out before players' track is left out, so recorded track doesn't change the odds.
   A railroad can't grow onto a route that ends within one hop of another railroad's cities, so a new game's starting railroads (`initializeIndependentRailroads`, one route each) are drawn again until at least `MIN_GROWABLE_RAILROADS_AT_START` (3) of them have room to grow, up to `MAX_PLACEMENT_DRAWS` (100) times; after that the layout where the most can grow is kept, so a start with fewer than 3 is still valid. About 63% of layouts qualify, so the fallback practically never happens. Without the redraw, about 1% of layouts were a cluster where none could ever grow.
3. `G.roundReport` is built by diffing the state before and after (`roundReport.ts`).
4. If the round that ended charges debt service (`debtServiceDue`), every player pays it (`chargeDebtService` in `phaseConfig.ts`), and what each paid goes in `G.roundReport.debtService`. A player who can't pay all of it loses 5 ties here. The final round is charged too, before the check that ends the game.
5. If someone took Go first next round, `ctx.playOrder` is rotated so they lead (`rotatedToStart`), and `G.goFirstNextRound` is cleared.
6. If any player has `GAME_END_TIES` (40) or more ties so far (`tiesSoFar`: contracts, less bankruptcies), `G.gameEndReached` is set, and `endTurn` (`events.ts`) moves the game to `game-end`, after any bankrupt players have sold track. Because the check runs only at a round's end, everyone finishes the round first.

Randomness (contract generation, market expiration, railroad growth) lives in the app, never on the table. Functions that roll take an injectable `random` where tests need it.

---

## Money and deliveries

- All amounts are dollars, in multiples of $1,000; debt is in multiples of $5,000.
- `deliveryBreakdown()` (`src/rules/finance.ts`) is the single source for a delivery's money: contract value, engine bonus, Upgraded Stations, and the total. The receipt and the move use it. Deliveries never charge debt service, so none is refused for lack of cash.
- Debt service (`src/rules/finance.ts`) is charged at the end of round 5 and of every round from round 9 (`debtServiceDue`, `nextDebtServiceRound`): 10% of debt, rounded down to $1,000 but at least $1,000 (`serviceOn`). The numbers are the `DEBT_SERVICE_*` constants in `rulesData.ts`.
- A player without the cash pays what they have and goes bankrupt (`serviceShortfall`, [Bankruptcy](#bankruptcy)).
- The charge isn't in `G.turnLedger`, which is one player's turn. The round report (`DebtServiceBox.tsx`) shows it; after the final round, when the report doesn't open, the final scores do.
- Every money change adds a line to `G.turnLedger` (read out by `GameAnnouncer`, and saved by the turn log). The bot runner looks for the `LEDGER_LABELS` to resume a turn safely, so keep those labels stable.

### Bankruptcy

The designer's decisions and the reasons for them are in [BANKRUPTCY_PLAN.md](BANKRUPTCY_PLAN.md). The rules functions are in `src/rules/bankruptcy.ts`; the sheet, the move and the bots all use them.

- The charge takes the player's cash, adds 1 to `bankruptcies` (5 ties at once, `BANKRUPTCY_TIES`) and records the `shortfall`. Nothing takes a bankruptcy back, not even Edit playtest.
- The player sells track with `sellTrack(playerID, segments)`, which takes the whole sale and checks the network it leaves: still in one piece, at least one Segment, and every protected city still connected (Hub, Railyard, the Exchange's supplying cities, 5 cities of the Regional Office's region). The order they were chosen in doesn't matter. A sale with a Segment it doesn't need is refused, and so is one that falls short while anything else could be sold.
- A Segment sells for `printedTrackPrice`: no parallel surcharge, no Hub discount.
- What track can't cover goes on the player's debt, rounded up to $5,000, with the rounding kept as cash. Players with nothing to sell, and games that don't record track, are settled this way at the round's end, with no sale.
- Selling the last connection to the West Coast sets `G.westCoastFirst` to null for good. Later track, and Edit playtest giving the track back, don't restore the bonus.
- Sold Segments also leave `acquiredTrack`. `railroadsAcquired` doesn't change. Cities that leave the network leave `activeCities`, so they stop attracting contracts.
- The app doesn't know where engines are, so it only tells the player where an engine in a cut-off city must go (`cutOff`): the nearest network cities, counting every Segment on the map.
- The sale is saved again every few seconds until the stored game has it (`saveSale`), since every other device waits for it.
- If the player has left, Edit playtest can skip the sale and put the whole shortfall on their debt.

---

## Scoring and the end of the game

During play the app shows each player's ties so far (`tiesSoFar`: from fulfilled contracts, less 5 for each bankruptcy; it can be negative). At the end of a round in which a player reached `GAME_END_TIES`, the game moves to `game-end` and every device opens the final scores (`EndOfGameSheet.tsx`), from `finalScore()` and `rankFinalScores()` in `src/rules/finalScore.ts`:

- Contracts, acquired independent railroads, Monopoly (the Commodities Exchange commodity, checked only when bought), Regional Office and Challenger are scored (2 ties for each Challenger, so 4 with two).
- Each bankruptcy costs 5 ties, shown as "Bankruptcy". Players lost them when it happened, so they also count against the 40 that end the game.
- The West Coast bonus goes only to the first player whose track reaches a West Coast city, built or acquired with an independent railroad (`src/rules/westCoast.ts`). The moves that change track (`buyTrack`, `acquireIndependentRailroad`, and the `setPlayerBoard` fix-up) record them in `G.westCoastFirst` as it happens. They keep it unless a fix-up takes their coast track away; then it goes to a player who still has some. A bankruptcy is different: nobody gets the bonus after it. The final scores read it with `westCoastFirst()`, which works it out from `track` for games saved before it was recorded. If several players were already there, it picks the one who got there in the fewest Segments, a guess. Games that don't record track award nobody.
- Tiebreakers aren't applied (the first one, most Segments, could now be counted from `track`). Equal totals share a rank, and the sheet says to break the tie at the table.

The bots compute their own estimate in `src/bots/engine/scoring.ts`, using the formulas in `rulesData.ts` (`MONOPOLY_TIES`, `REGIONAL_OFFICE_END_TIES`, …). It doesn't score the West Coast bonus.

---

## Gaps between the rulebook and the code

Rules the rulebook describes that the code doesn't do, or does differently. Check this list before assuming a rule is built, and update it when you build one.

| Rule | State |
|---|---|
| What a purchase needs in the player's network: a Hub or Railyard city, the Regional Office's 5 cities, a city of the independent railroad | Not checked, though `track` now makes it possible |
| Tiebreakers | Not applied; equal totals share a rank (see above) |
| West Coast bonus (+3 at game end for the first player whose track reaches a West Coast city) | Built, except in games that don't record track; the bots' scorer doesn't score it |
| Monopoly contract weighting (40/50/60%) | Built as a chance on the first non-Regional-Office private offer every time, not only "after deliveries near it" (⚑Q13) |
| Hub destinations: "your Hub City and the Cities next to it show up more often" | Only the Hub city is boosted; its neighbors aren't. |
| Connection bonuses | Dropped from the rulebook; not built (⚑Q4) |
| Discarding a claimed Market Contract | The app's contract menu allows it (`deleteContract`); the rules don't mention it (⚑Q8). |

---

## Playtest-only moves

These moves exist for testing and fixing games, not for players following the rules. Don't call them from normal rules flows, and don't build rules on them.

| Move | Used by |
|---|---|
| `claimHubCity`, `claimRegionalOffice` | Free edits; the real path is `buyUpgrade` |
| `setPlayerBoard` | Edit Playtest dialog (`EditPlaytestDialog.tsx`): correct cash, debt, engines, cargo, upgrades, active cities, track |
| `fillMarketTableau` | The +M button; the real path is the first Mogul purchase |
| `generatePrivateContract`, `generateMarketContract` | Developer tools |

[`src/bots/rules/coverage.ts`](../src/bots/rules/coverage.ts) labels every move, and is a good map of which are real.

---

## Changing a rule

1. **Get the rule from Jeff**, and update the [rulebook](rulebook/Wood%20and%20Steel%20Rulebook.md) and [Quick reference](rulebook/Quick%20reference.docx) (a Word file). Remove the ⚑Q from [EDITOR_NOTES.md](rulebook/EDITOR_NOTES.md) if it answers one.
2. **Numbers** go in `src/rules/rulesData.ts`; pure rule logic in `src/rules/` (no stores, no React). The player app, the board app and the bots all import from there.
3. **Moves** go in `src/stores/gameActions.ts`, listed in `MOVES_BY_PHASE` (`src/stores/moveValidation.ts`). Refuse with a `console.warn` and `return false`, like the existing moves. Add a ledger line for any money change, and pass `withAction` what "Actions this turn" should say.
4. **Player app copy:** action labels and upgrade one-liners in `src/components/ActionsSheet.tsx`, the delivery receipt, the round report.
5. **Board app** if it shows the thing (read-only; see [BOARD_AGENT_GUIDE.md](BOARD_AGENT_GUIDE.md)).
6. **Bots:** `rulesFingerprint.test.ts` fails whenever the rulebook, this guide, the map data, `playerBoard.ts` or `MOVES_BY_PHASE` changes, and `coverage.test.ts` fails when an action or upgrade heading in the rulebook (each `###` under `## Actions` and `## Upgrades`) or a move is added or renamed. Follow [BOT_AGENT_GUIDE.md](BOT_AGENT_GUIDE.md), Rule changes.
7. **This guide:** the action table, the upgrade table and the gaps.

---

## Testing

```bash
npm test
npm run typecheck
```

| Area | Tests |
|---|---|
| Rules numbers and functions | `src/rules/*.test.ts` |
| Moves: money, engines, upgrades, Undo, End turn | `src/stores/playerBoardMoves.test.ts` (its `setUp()` puts player 0 in `play` with starting cities and a snapshot) |
| Market claiming and expiration | `src/stores/marketContracts.test.ts`, `marketExpiration.test.ts` |
| Go first, round report, debt service at a round's end | `src/stores/goFirst.test.ts`, `roundReport.test.ts`, `gameEnd.test.ts`, `src/components/roundReport.test.tsx` |
| Buying track: rules, the sheet, the saved plan | `src/rules/network.test.ts`, `track.test.ts`, `src/components/buyTrackSheet.test.tsx`, `trackPlan.test.tsx` |
| Contract generation, railroad growth | `src/Contract.test.ts`, `src/independentRailroads.test.ts` |
| Player app sheets | `src/components/*.test.tsx` |
| Bots' rules and scoring | `src/bots/engine/*.test.ts`, `src/bots/rules/*.test.ts` |

To try a rule end to end, `npm start` and open a game with bots ([BOT_PLAN.md](BOT_PLAN.md)), watching it on `/board`. `npm run bots:tournament` plays whole bot games headless, which is the quickest way to see how a rules change shifts strategy.
