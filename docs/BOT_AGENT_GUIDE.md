# Bot Players — Agent Guide

**Audience:** AI agents changing the playtest bots in `src/bots/`, or changing rules, moves, or game data the bots depend on.
**Plan and status:** [BOT_PLAN.md](BOT_PLAN.md). This guide grows with each milestone; it is completed in M8.

---

## Invariants

| Invariant | Description |
|---|---|
| **Playtest only** | Bots ship where `/board` ships (`__INCLUDE_BOARD__`). `App.tsx` reaches `src/bots/` only through lazy imports; `botIsolation.test.ts` and `npm run check:board-build` enforce it. |
| **No core logic changes** | Bots change `G`/`ctx` only by calling the existing moves. Never edit `gameActions`, `moveValidation`, `phaseConfig`, `phaseManager`, `events`, or `Contract` for the bots. |
| **Pure engine** | `src/bots/engine/`, `src/bots/heuristic/`, and `src/bots/rng.ts` import no stores (type-only imports are fine), React, Supabase, or browser globals, so they can run on a server. Enforced by `botIsolation.test.ts`. |
| **Bot-private state** | Plans, delivery counts, and narration live in `bot_states` (`src/bots/state/`). Cash, debt, engine types, cargo, and upgrades live in `G` like every player's and change only through moves (`borrow`, `repay`, `buyTrack`, `buyEngine`, `buyUpgrade`, `setCargo`, and the payment in `toggleContractFulfilled`). So does track, in `G.players[].track`; games started before the app recorded it have none, and there bots pay with `payForTrack` and go by the board's track. Physical-table state (engine positions) goes to `board_states` as ordinary `BoardOp`s, and so do the bot's lines for the track it buys, which the board shows only in games that don't record track. Every change must be re-appliable after a reload or save conflict: each money move happens at most once a turn and `isMoveDone` finds it in `G.turnLedger` (`buyTrack`: in the bot's `track`). |
| **Rules tripwire** | `src/bots/rules/rulesFingerprint.test.ts` fails whenever the rules, moves, or game data change. See [Rule changes](#rule-changes). |

## Engine map (`src/bots/engine/`)

| File | Role |
|---|---|
| `rulesData.ts` | Re-exports `src/rules/rulesData.ts`: costs, prices, debt service, limits, bonuses, shared with the player app. Rules defaults are marked `DEFAULT`. |
| `world.ts` | `BotWorld` (one bot's view: `G`/`ctx` slice, whole board, its `bot_states` record plus its money from `G` as `BotView`, turn bookkeeping) and `buildWorld`, which fills the board's track, engine types, cargo, and upgrades from `G`. Bots never read another player's lines off the board in a game that records track, so they pay the same prices as the `buyTrack` move. |
| `network.ts` | Map and own-track graphs: BFS, paths, network cities, buildable routes. |
| `costs.ts` | Track cost, engine purchases and trade-ins, independent railroad prices, upgrade availability. Engine purchase options, the Service Yard gate and monopolizable commodities come from `src/rules/engines.ts`. |
| `finance.ts` | Re-exports `src/rules/finance.ts`: delivery payment, debt service, borrow and repay options. |
| `movement.ts` | Engine runs: generating them (`runOptions`, `roundhouseOptions`) and checking paths. |
| `scoring.ts` | Railroad ties, including the bonuses the app doesn't show, and what a contract would earn the bot (`tiesFor`). |
| `actions.ts` | `Action`, `listActions`, `applyAction` → predicted world plus effects (app moves, board ops, `requestOffers`, narration). |
| `narration.ts` | Plain templates: third person by name, no pronouns. |

## Heuristic player (`src/bots/heuristic/`)

| File | Role |
|---|---|
| `strategies.ts` | The six strategies: labels, summaries, and affinities (multipliers on what a kind of purchase is worth). |
| `weights.ts` | Weight bands per strategy; weights are drawn once, when a bot's record is created. |
| `params.ts` | Weights → concrete numbers (max debt, horizon, payback, tie value, choice band); `chooseWithinBand` for near-best random choices. |
| `plans.ts` | `cheapestPath` (own track free, independent routes off limits) and delivery plans: engine, supplier, track to build, turns, utility, rate, affordability. |
| `invest.ts` | What engines, upgrades, and independent railroads are worth over the horizon; `worthwhile` filters by value and payback. |
| `ahead.ts` | Track beyond the current contracts: what the next private offers are likely to name (`likelyOffers`), how much track the best of them would lack (`expectedMissing`), and the segments worth building now (`trackAhead`). |
| `bankruptcy.ts` | What a bankrupt bot sells (`trackToSell`) and where its cut-off engines go (`cityForEngine`). |
| `policy.ts` | `heuristicPolicy`: required choices → plans for both engines (`assignEngines`) and free pickups → deliveries → with one action left, a loan for this round's debt service if the bot is short → with both actions left, track a loaded engine is about to need, a purchase, or the plans' track → one Run Trains moving both engines → the same choice again, or a loan for track the bot can't afford → redraw, repay, or end the turn. |

Tuning: valuations are deliberately simple. Change them with `playthrough.test.ts` (`BOT_LOG=1 npx vitest run src/bots/heuristic/playthrough.test.ts` prints each strategy's results), the tournament, and the solo benchmark (below).

**Two engines.** Run Trains is once a turn and moves one or both engines, so the policy plans both at once: `assignEngines` gives each engine a different contract (a private one and a claimed or claimable market one, usually), and `runPlans` moves both in the same action, after the turn's purchase or build. Loads can't be dropped, so an empty engine never plans or delivers a held contract (private, or a claimed market one) that the other engine's load needs (`strandsCargo`); a stranded load idles an engine for the rest of the game. Open market contracts don't count as destinations for a load aboard: they're claimed only on pickup, so a loaded engine never plans one, and an empty engine may claim one for the same commodity. When both engines can deliver, they deliver two different contracts in the same action. `estimateTurns` counts a turn for each run. A build or a loan on the way to the pickup adds a turn of its own, since purchases compete for that action; once the engine is loaded, its track comes first (Loaded engines first, below) and shares turns with its runs.

**Avoiding stalls.** Three rules, tested in `heuristic.test.ts` (`avoiding stalls`), came from a playtest game where bots sat for turns with loaded engines and no money. An engine whose target is off the bot's network moves to the end of the track that leads there (`trackEnd`), so it can deliver on the turn the missing track is built. A purchase must leave enough cash for the best plan's next track, or a loaded engine's if that costs more, whatever the bot's debt tolerance (`trackKeep`, `reserve`). A bot that can't afford a plan's next route borrows for all the track the plan still needs, as far as its debt limit allows, and does so with a single spare action before it considers going first (`borrowForTrack`). Past the limit (`EMERGENCY_DEBT`), it still borrows only for the next route, with the cargo aboard. A bot with nothing aboard and no plan it can pay for within its limit would earn nothing and stay stuck, so it may use the same emergency room (`rescuePlan`). An empty engine with no plan it can pay for moves into place whenever the other engine runs, or with a spare action before the bot considers going first (`idleRuns`, tested in `idle engines`). It heads for the pickup of the best plan it's saving for, without loading, or with no contract to work on, for the best-supplied city on the bot's network.

**Loaded engines first.** A loaded engine's missing track, or a loan for it, comes before any purchase once putting it off a turn would make the engine wait (`finishLoaded`, `trackSlack`, tested in `avoiding stalls`). Until then the action is free for a purchase: an engine three runs from the gap doesn't need the track yet. The exception is a bot with one engine (`needsEngine`): a better or second engine still goes ahead of the track. Without the exception, a 600-game tournament had the second engine in round 5.3 instead of 2.9, and the bots were no faster overall. This came from the four playtest games of December 23–29, 2026, where a human averaged 1.70 ties a round and the bots 1.15–1.24 in tournaments. In 18% of the bots' engine-turns a loaded engine was waiting for track, and in 24 of the 111 waits the bot had the cash for that track but spent the action on an engine, an upgrade, or a railroad.

**Placing the starting engine.** It goes in a starting city that supplies the contract's commodity, so it loads for free (`choosePlacement`, tested in `heuristic.test.ts`). If both do, it's the one with the cheapest way to the destination. This came from a playtest game where a bot with cotton in Charleston started in Savannah, planning to build to Atlanta's cotton.

**First engine.** Two rules, tested in `heuristic.test.ts` (`with only a John Bull`), came from a playtest game where a Builder bought Upgraded Stations with a John Bull, then moved one city a turn with no cash for an American. Expected deliveries follow the engines the bot has (`expectedPace`), up to a typical game's pace, so Upgraded Stations isn't valued on deliveries a John Bull can't make. Trading in the John Bull is valued by the income the faster engine brings, and needn't pay back within the bot's patience (`anyPayback`), since everything else waits on it. It still has to be worth more than its price and the action it takes, and a bot still doesn't borrow past its limit for it.

**End-of-game push** (`endgame.ts`, tested in `endgame.test.ts`). Cash and debt don't count in the final score, so bots turn both into ties as the game runs out. Over the last `PUSH_TURNS` turns (about 10, judged from the leader's pace), a dollar is worth less each turn (`cashWorth`). A purchase that adds ties needn't pay back, better engines count their share of the Challenger they lead to, and track toward the West Coast counts its share of that bonus while no one's track has reached it (acquiring a railroad that gets there first earns the bonus too) (`tieInvestments`). Bots borrow for ties up to `PUSH_DEBT` past their limit, with a spare action if they can, and stop repaying. The emergency room above is added on top (`emergencyDebt`). Once a player has the ties that end the game, or a player still to play this round is ready to reach them (by the engine's own rules from that player's seat, on track they already have, `isFinalTurn`), each bot searches pairs of actions for the most ties, with no debt limit (`finalTurnAction`); ending the turn short of the final round's debt service counts as the 5 ties it costs. Borrowing to buy ties at the end is fair play (decided 2026-12-23).

**Idle cash.** Cash above `IDLE_CASH` counts for less than its face value when a bot weighs a purchase, down to nothing above `SPARE_CASH` (`priceOf`, `invest.ts`), and it stretches the payback the bot accepts. This came from a playtest game where an Express bot held $43,000–$64,000 for six rounds with two Pacifics, turning down every engine because none was worth its full price, while another Express bot spent its cash on two Challengers and won.

**The opening loan.** Borrowing takes an action whatever the amount, and until debt service comes every round (round 9) debt costs almost nothing. So a bot's first loan is a full $25,000 (`openingLoan`), whatever its debt tolerance: `params` lets every bot owe that much until then (`cheapDebt`). From round 9 the bot goes by its own limit and borrows only what it needs. It takes the loan when it first needs one for a purchase or track, or with a spare action when it would buy something next turn that it can't pay for (`borrowToOpen`). In four playtest games the human's first loan was $10,000–$25,000 by round 3, while bots took about three loans of $8,000 each. A later loan before round 9 also covers up to `LOAN_AHEAD` more purchases the bot would borrow for next, within its limit (`loanAhead`). What a bot still owes on its opening loan past its limit doesn't use up the room to borrow past it in an emergency or for ties at the end (`openingExcess`). The bot's record keeps that amount (`openingDebt`), since `G` has only the total: counting all debt would let each emergency loan make room for the next.

**Track ahead.** The app draws private offers near a player's active cities ([CONTRACT_AGENT_GUIDE.md](CONTRACT_AGENT_GUIDE.md#private-contract)), so bots can tell which segments their next contracts are likely to need. A segment is worth building ahead when its price and the wait it saves (`DELAY_PER_SEGMENT`), times the chance that a later contract needs it, beat its price. It goes in the part of a build that the plans leave unused, or in a build of its own with a spare action, and only with cash to spare (`withTrackAhead`): after this round's debt service, the plans' track, and the next purchase. A bot that finds repaying worthwhile (Debt, below) does that first. A bot with one engine saves for its second instead, and one with an idle engine saves for the contract that engine is waiting to afford. If you change the draw's ranges or weights in `Contract.ts`, change `likelyOffers` with them.

Together, the opening loan and track ahead raised contract ties a round from 1.28 to 1.33 in a 600-game, 4-player tournament (seed 2), and final ties by 1.4 in games of the same length. Most of that is probably the loan: bots built only 0.3 segments ahead each per game, and the two weren't tested apart. Builder gained the most (its limit had been $10,000) and won 41% of its games, Speculator 14%.

**Debt.** Every player pays 10% of their debt at the end of round 5 and of every round from round 9, and one who can't goes bankrupt: 5 ties lost at once, and track sold to cover the shortfall. So the policy decides as if that cash were already spent (`setAsideService`; the bot's cash can be negative), and a bot that would still be short borrows with its last action, past its limit if need be, when 5 ties and track worth the shortfall are worth more to it than the action (`borrowForService`). `invest` charges a purchase's loan the debt service it adds over the bot's horizon (`loanCost`; rounding makes some loans free); a purchase that needs a loan must beat the whole turn's runs (borrowing and buying take both actions). Bots repay with spare cash only from round 9, and only when the debt service it saves by the end of the game is more than the repayment.

**Benchmarks.** The tournament summary has a Pace section: ties per round, the round each seat reached 20 and 40 ties, when it bought its second engine, and the share of Run Trains that moved both engines. `npm run bots:tournament -- --games 60 --players 1 --seed 2 --name solo` is the solo benchmark: one bot a game, rounds to 40 ties with no one in the way, written to `results/solo.md`. Compare both with the committed results, and with human games' turn logs ([TURN_LOG.md](TURN_LOG.md)).

**Game end.** A headless game ends as the rulebook says: once a seat has 40 ties from contracts, the rest of the round is played, then play stops (`ctx.phase === 'game-end'`). Before December 2026 the harness stopped at the turn a seat reached 40, which favored early seats; results from before then aren't comparable on win rate.

**Replay.** A headless game depends only on its seed: not on the clock, and not on the games played before it in the same process (`tournament.test.ts`, "a game depends only on its seed"). `playGame` seeds `Math.random`; anything else a game reads must not vary between runs. Contract ids carry `Date.now()`, so `newContract` adds a serial to keep them unique: before December 2026, two contracts for the same commodity and city made in the same millisecond (two seats drawing the same starting contract, say) shared an id, and moves, which find contracts by id, sent one seat's delivery to the other's contract.

**Starting pairs experiment.** `npm run bots:tournament -- --experiment starting-pairs --players 3 --strategy builder --seeds 8` assigns starting pairs instead of letting bots choose, and plays every legal set of pairs in every turn order on shared seeds ([STARTING_PAIRS_EXPERIMENT.md](STARTING_PAIRS_EXPERIMENT.md)). `--shard k/n` and `--merge n` split it across processes; `--orders rotations` plays only the rotations of each turn order; `--bonus 5000 --bonus-cities Montreal,Charleston` gives those cities' pairs extra starting cash.

## Runner (`src/bots/runner/`, `src/bots/host/`)

| File | Role |
|---|---|
| `ports.ts` | `GamePort`, `BoardPort`, `BotStatePort`, `Clock`: everything the runner needs from outside. A server runner implements these instead of `host/hostPorts.ts`. |
| `runner/runTurn.ts` | `runBotTurn`: one turn. Per action: policy chooses from `listActions`, `applyAction` checks it, the action and its effects are saved as `turnInProgress.pending`, the effects run, then narration is saved and `pending` cleared. |
| `runner/steps.ts` | Step keys (rebuild the turn's actions after a reload) and `isMoveDone` (skip moves `G` already shows when resuming). |
| `runner/simplePolicy.testHelper.ts` | A small predictable policy for runner tests. Live bots use `heuristicPolicy`. |
| `host/hostPorts.ts` | Host implementations: moves call the app's move functions, then wait until the stored game matches the store; board ops go through `src/board/boardRowOps.ts`. |
| `host/BotRunner.tsx` | Lazy-mounted by `App.tsx`. On the host only: creates `bot_states` (retrying until it works), plays each bot's turn when it's current, and writes a heartbeat (`runnerSeenAt`) every 10 seconds. If setup or a turn fails, it shows the host a "Bots paused" notice with the error and retries every 5 seconds. |

**Realtime echoes:** the host's app applies realtime echoes of its own saves, and a late echo of an older save can briefly rewind the store. So `applyMove` waits for the stored game to equal the state the move produced (re-saving that state, never the live store), then restores the store if it stays rewound, and `runBotTurn` calls `GamePort.settle()` first so a bot never acts on a rewound store. The store can also be *ahead* of the row: the host's own End Turn saves in the background, and the runner starts the bot's turn the moment the store changes. So `settle()` re-reads the row while it waits and, if they still differ, restores the store to the newest row, never the first one it read. (Restoring to the first read once rewound the host's store to before End Turn, so the bot never started its turn.)

**Adding a move to the engine:** add it to `GameMove` (`engine/actions.ts`), `callMove` (`host/hostPorts.ts`), and `isMoveDone` (`runner/steps.ts`), so a resumed turn neither skips nor repeats it.

A "segment" in the rules is one route between two cities: moves, the two-route build limit, and Hub and Railyard ranges all count routes. A route's length (1–5) only sets its cost.

## Narration on the board

Each action's narration lines are saved to the bot's `log` in `bot_states` (the last 20 turns). The board reads them read-only (`src/board/useBotNarration.ts`, `botNarration.ts`), by realtime and by re-reading every 10 seconds, since realtime delivers nothing if the board opened before the row or table existed, and lists the latest turn's lines at the top of the bot's tray card (no heading), plus "Waiting for the host's app" when it's the bot's turn and `runnerSeenAt` is over 30 seconds old. The board may import only `bots/state/botStates` and `bots/state/botStatesAdapter`; `botIsolation.test.ts` checks this. New narration goes in `engine/narration.ts` and the action that produces it, in the same terse style: no subject, no articles, "&" for "and", no final period.

## Rule changes

The fingerprint covers the rulebook (`docs/rulebook/Wood and Steel Rulebook.md`), `docs/RULES_AGENT_GUIDE.md`, `MOVES_BY_PHASE` in `src/stores/moveValidation.ts`, `src/data/*.ts` (except `index.ts`), and `src/rules/playerBoard.ts`. When `rulesFingerprint.test.ts` fails:

1. **See what changed since the bots were last reviewed:**

   ```bash
   git diff $(git log -1 --format=%H -- src/bots/rules/rulesFingerprint.ts) -- docs/rulebook docs/RULES_AGENT_GUIDE.md src/stores/moveValidation.ts src/data src/rules/playerBoard.ts
   ```

2. **Decide the bot impact** of each change:
   - A new or renamed move, or a new or renamed `###` heading under the rulebook's `## Actions` or `## Upgrades`, also fails `coverage.test.ts`. Label it in `src/bots/rules/coverage.ts` as `used` (with where), `ignored` (with why), or `notInApp`.
   - New or changed numbers: update `engine/rulesData.ts`.
   - New or changed mechanics: update the engine module that owns them (table above) and its tests. Add narration for any new action.
   - Map data changes (routes, cities, commodities) usually need nothing beyond the tests passing.
   - Wording-only changes: no bot change.
3. **Rerun the tests and, if the user agrees, the tournament** (always ask before running one), and compare strategy results with the last run.
4. **Acknowledge:** `npm run bots:ack-rules` rewrites `src/bots/rules/rulesFingerprint.ts`. Commit it with the bot changes, or on its own with a note that the change has no bot impact. Never run it just to silence the test.

## Rules defaults

The rules were clarified on 2026-11-09 and the engine follows them, including: track and acquired railroads must connect to the network; a flat parallel surcharge (changed 2026-12-28, below); pickups any time an empty engine is in a supplying city; the repay threshold; when the Service Yard opens; Upgraded Stations outside the engine bonus; the Hub discount and when it applies; Mountain and Challenger rounding; one claimed market contract; and the bonuses.

On 2026-12-02 the John Bull became trade-in only (the next engine always replaces it, so the Mogul is the first possible second engine; `enginePurchaseOptions`), the Market became one contract per player plus one (`marketTableauSize`), and the Regional Office dropped its condition on other players' routes in the region (`regionalOfficeRegions`; one office per region still holds).

On 2026-12-05 some starting city pairs gained a starting cash bonus that depends on the number of players (`STARTING_CASH_BONUSES`, `startingCashBonus`); the `generateStartingContract` move adds it to cash, and the engine mirrors it. Bots now choose their starting pair at random among the open pairs, not by value. On 2026-12-08 a negative entry became a penalty (Boston–Portland ME at 3 and 4 players): the same code takes it from cash, and the narration calls it a penalty. On 2026-12-09 the table was restated as each pair's total starting cash (`STARTING_CASH_BY_PAIR`, `startingCash`; anything not listed starts with `STARTING_CASH`, $10,000), with the same amounts: the move and the engine now set cash to it rather than adding a difference, and the narration says "with $14,000 starting cash" for every pair.

Also on 2026-12-05, a starting Private Contract whose starting city with the commodity is 3 segments from the destination became worth at least $6,000 (`moneyValue`, via the contract's `subtype: 'starting'` and `startingCities`). Bots value contracts with `moneyValue`; the planner passes the held contract itself (`planDelivery`'s `target.contract`), not just its commodity and destination, so the bonus counts in plans too.

On 2026-12-07 the breadth and depth end-of-game bonuses were removed. The bots never planned for them; only their tie tally (`tieBreakdown`) counted them, and it no longer does, so tournament win rates from before then include them.

On 2026-12-19 borrowing was capped at $25,000 an action (it had no limit; bots stopped at $30,000) and the most a player can repay in an action rose from $10,000 to $25,000 (`LOAN_ACTION_MAX`, `borrowOptions`, `repayOptions`). The $15,000 debt floor still holds. Bots repay the most they can while keeping their cash reserve.

On 2026-12-12 an engine purchase became anything better than the engine it replaces, up to one level above the player's best (two with a Hub): with an American and a Prairie, the American can become a Mogul through a Pacific (`enginePurchaseOptions`). Bots weigh every option it returns, so they needed no change.

On 2026-12-13 a second engine (on the empty token, once the John Bull is gone) became any engine from the American up to that same limit, so it can match or be slower than the player's engine: a lone Challenger can add anything from an American to a second Challenger (`enginePurchaseOptions`). The bots' value for a second engine (`engineValue` in `heuristic/invest.ts`) now scales with its reach against their best engine's, so a slow, cheap second engine isn't valued like a fast one.

Also on 2026-12-13 the Challenger's 2 end-of-game ties became explicitly per Challenger, so two Challengers earn 4. The bots' tie tally (`tieBreakdown`) counts each one, and `engineValue` already added the 2 ties for each Challenger bought.

Run Trains became once a turn on 2026-12-01, like every other action, and the Roundhouse's second engine may move any number of routes to meet the first. That meeting move follows the bot's own track like every engine move; a player's network is always connected, so the second engine can always reach the first.

On 2026-12-28 a Segment became limited to 3 tracks (`MAX_TRACKS_PER_ROUTE`; it was 4), and the third track's parallel surcharge doubled to $2,000, or $4,000 on a Mountain Segment (`parallelSurcharge`). `canBuildRoute` and the planner's `edgeCost` treat a full Segment as closed, and `trackCost` counts the other players' tracks.

Also on 2026-12-28, a starting Private Contract became worth at least the cheapest track from the player's starting cities to its destination, at printed prices (`cheapestTrackCost`, in `moneyValue`). Bots already value and plan the held contract with `moneyValue`, so they needed no change.

Also on 2026-12-28 a player could no longer buy an engine they already own, as a trade-in or as a second engine, except a second Challenger (`DUPLICATE_ENGINES_ALLOWED`, `enginePurchaseOptions`). So a lone American can add only a Mogul (or, with a Hub, a Consolidation), and with an American and a Prairie, the American can become a Mogul, Consolidation, or Pacific. A pair bought before the change stays. Bots weigh every option it returns, so they needed no change; tournament results from before then include matching pairs.

On 2026-12-31 debt service stopped depending on deliveries. It was $1,000 per $5,000 of debt, once on the first Central delivery and then on every delivery from the first Western one, and a delivery the player couldn't pay for was refused. It's now 10% of debt at the end of round 5 and of every round from round 9 (`debtServiceDue`, `serviceOn`), with an automatic loan and −2 ties for a player who's short (`debtServiceCharge`, `AUTOMATIC_LOAN_TIES`, counted by `tieBreakdown`). The bots now treat debt as cheap until round 9 rather than until their first Western delivery, set the round's debt service aside, borrow to cover it, and never refuse a delivery. The bots haven't been tuned for it. `results/summary.md` (4 players) was rerun on 2027-01-01; the 3-player, 5-player and solo results are still from before the change.

On 2027-01-01 the West Coast bonus changed to count track acquired with an independent railroad, not only track built, and the app began awarding it itself (`src/rules/westCoast.ts`). `westCoastOpen` now closes on any player's track there, and `endTiesOf` and `finalTurnAction` add the bonus to an acquisition that reaches the coast first.

Also on 2027-01-01 the Commodities Exchange's end-of-game ties became a value for each of 17 commodities (1 to 6; they had been 2, 3 or 4 by the number of supplying cities, for 10), and a player with one earns an extra tie for each contract for its commodity they fulfill. Plans count that tie (`tiesFor`), `applyAction` records it on the contract as the move does, and `upgradeValue` adds it for the contracts the bot holds and a share of its later deliveries (`EXCHANGE_DELIVERY_SHARE`). `upgradePurchases` also stopped offering a commodity another player's Exchange covers, which the app refuses. Bots don't build track to reach an Exchange's cities: they buy one when their network already does. In 600 4-player games before and after (seed 2), Exchanges went from 0.8 to 1.3 a game, and the share of winners with one from 29% to 54%; game length stayed at 27 rounds. Most are bought in the last few rounds for their end-of-game ties, so bots averaged only 0.3 deliveries of the commodity after buying one. Copper was bought twice in 600 games.

On 2027-01-02 bankruptcy replaced the automatic loan and its 2-tie penalty ([BANKRUPTCY_PLAN.md](BANKRUPTCY_PLAN.md)). A player who can't pay debt service loses 5 ties at once (`BANKRUPTCY_TIES`; `gameEndTies` counts them, so they put off the end of the game) and sells track. A bankrupt bot sells between rounds on the host's device (`runner/runSale.ts`): first the track its current contracts don't run on, and its last way to the West Coast only if nothing else is left when it holds that bonus. Then it moves any engine the sale cut off to the nearest city in its network, whichever is closer to its plan. Bots now weigh being short at 5 ties plus the shortfall when they decide whether to borrow. They haven't been tuned for it: how much debt is worth taking on may have changed. In 600 4-player games before and after (seed 2, `results/summary.md`), only 7 of 2,400 seats went bankrupt, 1 of them twice; game length stayed at 27 rounds and no win rate moved by more than a point. Those games were played before two fixes to rare cases: bots no longer build for a West Coast bonus that was lost for good (`westCoastLost`), or take a turn as their last when the leader is about to go bankrupt (`endsGame`). The 3-player, 5-player and solo results are still from before the change.

Also on 2027-01-02 the city of a Railyard moved to `G` (`railyardCity`). Bots give it to `buyUpgrade`, and `buildWorld` reads it from `G`.

No open defaults remain. If a rules question comes up, mark the engine's choice `DEFAULT` in `engine/rulesData.ts`, list it here, and ask Jeff.

Pickups are modeled two ways: as events of a run (in any city on the path, including where the engine starts) and as the free `pickUp` action for an engine that is stopped or was just placed.
