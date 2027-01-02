# Bankruptcy plan

**Status: approved and built, 2027-01-02.** How it works now is in [RULES_AGENT_GUIDE.md](RULES_AGENT_GUIDE.md#bankruptcy); this records the decisions behind it.

Bankruptcy replaces the automatic loan. A player who can't pay debt service loses 5 railroad ties and sells track until the shortfall is covered.

This also adds a Railyard city to the app, because a bankrupt player may not cut off their Railyard.

## Please check these

The spec doesn't settle these. Each one says what was built; Jeff approved them with the plan.

1. **A player always keeps at least one segment.** Selling the last one would leave no network for their engines.
2. **Some chosen segments can't be crossed out.** You asked for the least valuable ones to be crossed out when they aren't needed. Sometimes keeping one would leave it cut off from the rest of the network. That one stays in the sale, and the app tries the next least valuable. See the [second example](#examples).
3. **A segment is also crossed out when the extra exactly equals its value.** If $2K can be removed and the sale still covers the shortfall to the dollar, it isn't needed.
4. **Removing a segment from the tally also removes any that depended on it.** If you could sell B only because A was sold, removing A removes B. The Build track plan already works this way.
5. **The list turns back on once the tally no longer covers the shortfall.** Your sentence about this was cut off after "until they remove enough".
6. **Bankruptcy can stop the game from ending.** A player who reaches 41 ties in the round they go bankrupt drops to 36, so the game goes on.
7. **The penalty applies every time.** A second bankruptcy costs another 5 ties.
8. **Acquired railroads still score.** Selling segments that came with a railroad doesn't take away its tie. Sold segments belong to nobody, and anyone may build there again.
9. **Cities that leave the network stop attracting contracts.** Private contract offers are drawn near a player's cities, so a city they've sold their way out of no longer counts.
10. **A Railyard bought before this change has no city recorded,** so the app can't protect it. The city can be added in the Edit playtest dialog.
11. **Older games that don't record track can't sell any.** There, a bankrupt player loses 5 ties and the whole shortfall is added to their debt.
12. **Moving an engine counts every segment on the map,** whether or not anyone has track on it, since the engine's own track is gone. If two cities are equally near, the player chooses.

## The rules

Decisions from your spec, your answers on 2027-01-01, and your review.

**Going bankrupt.** At the end of a round that charges debt service, a player whose cash doesn't cover it is bankrupt:

1. They lose 5 railroad ties at once. These count against the 40 that end the game, and their total can go below zero.
2. All their cash goes toward debt service. What's left unpaid is the shortfall.
3. They sell segments, one at a time, until the shortfall is covered. They may not sell more than they need. Any extra from the last sale is theirs to keep.

**What a segment sells for.** Its printed price: $2K to $6K by length, doubled for Mountain segments. Parallel surcharges and the Hub discount don't matter, and neither does how the player got it.

**What can't be sold.** A segment can't be sold if that would:

- split the network into separate pieces
- cut off their Hub city
- cut off their Railyard city (new)
- cut off a city that supplies their Commodities Exchange commodity
- leave fewer than 5 cities in their Regional Office's region; if they already have 5 or fewer, none of those cities can be cut off

**If that isn't enough.** When nothing more can be sold, the rest is added to their debt, rounded up to the next $5K. They keep the rounding as cash. There's no further penalty.

**Engines.** An engine in a city that's been cut off must move back into the network, with its cargo, by the fewest segments possible. The app doesn't know where engines are, so the player moves it at the table. The app does know which cities a sale cuts off, so it names the nearest network city for each one.

**West Coast.** If the player who reached the coast first sells their last connection to it, the bonus is gone for good. Nobody scores it, even if someone builds there later.

**What goes away.** The automatic loan and its 2-tie penalty, including penalties already given. If you reopen a finished game that had one, that player shows 2 more ties for each, which could change who won.

## The sale sheet

It opens by itself and has no Close button. Escape, swiping and tapping outside do nothing. Reloading brings it back, though the choices made so far are lost.

```
┌──────────────────────────────────────┐
│ You're bankrupt                      │
│ Debt service was $5K and you had $1K.│
│ You lose 5 railroad ties. Sell       │
│ segments to cover the other $4K.     │
│                                      │
│ Atlanta – Raleigh           $5K   ✕  │  ← tally: highest value first,
│ ~~Chicago – Milwaukee~~     ~~$2K~~ ✕  │    then in the order added
│                                      │
│ [       Sell 1 segment for $5K     ] │
│                                      │
│ Atlanta – Savannah              $3K  │  ← A to Z, scrolls on its own,
│ Charleston – Raleigh            $3K  │    faded once the shortfall
│ Des Moines – Omaha              $2K  │    is covered
└──────────────────────────────────────┘
```

- **Button.** "Sell segments" with nothing chosen, then "Sell 1 segment for $5K" or "Sell 3 segments for $13K". It's disabled until the sale covers the shortfall. If nothing more can be sold, it's enabled and reads "Sell 2 segments for $7K and borrow $5K".
- **List.** Two columns with rows of equal height. Long names are cut off with "…". It updates after every choice: segments that become sellable appear, and those that no longer are disappear.
- **Long tallies** scroll within their own area, so the list always has room on a phone.
- **A sale is final.** Undo on the next turn doesn't bring segments back.
- **Loans** can't be opened from the money strip until the sale is done.
- **Engine reminder.** When the chosen sale cuts off a city, a line below the button says where an engine there must go: "An engine in Milwaukee must move to Chicago." If two cities are equally near, it names both. The Round Report repeats it after the sale.

### Examples

**Crossed out.** Ben is $4K short. He picks Chicago – Milwaukee ($2K), then Atlanta – Raleigh ($5K). The second covers it alone, so Chicago – Milwaukee is crossed out. He sells 1 segment for $5K and keeps $1K.

**Not crossed out.** Ben is $4K short. His track ends Chicago – Des Moines – Omaha. He picks Des Moines – Omaha ($2K), which makes Chicago – Des Moines ($4K) sellable, and picks that too. $4K alone would cover it, but keeping Des Moines – Omaha would leave it cut off from everything else. Both are sold, for $6K, and he keeps $2K.

## What everyone else sees

- The Round Report opens as usual. Its Debt service section says "Ben is bankrupt: −5 railroad ties. Choosing segments to sell."
- Nobody can take a turn until every bankrupt player has sold. The toolbar says "Waiting for Ben to sell track".
- When Ben confirms, the report lists each segment sold and its price, and says to erase them from the map. It also says if the West Coast bonus is gone or if Ben's debt went up. It opens again for anyone who had already closed it, unless they've turned off automatic reports.
- Ben's own Round Report opens after his sale.
- If two players are bankrupt, both choose at the same time.
- After the final round, the final scores wait for the sale, then show it.
- Before debt service is due, the Loans sheet and the Round Report warn a player who would be short that they'd go bankrupt.

## How it's built

### Rules (`src/rules/`)

- `rulesData.ts`: add `BANKRUPTCY_TIES` (−5) and remove `AUTOMATIC_LOAN_TIES`. Add a printed-price function that `trackPrice` also uses.
- `bankruptcy.ts` (new, pure): which segments can be sold, the tally with its crossed-out segments, whether a finished sale is legal, and the nearest network cities to each city cut off. The sheet, the move and the bots all use it.
- A legal sale depends only on the network it leaves, not on the order of sale: if the remaining track is connected and keeps every protected city, some legal order always exists. So the move takes the whole set of segments and checks the result.
- Networks that are already in pieces (possible through a playtest edit or an acquired railroad, which the app doesn't check) are handled piece by piece: no piece may be split further.
- `finalScore.ts`: a "Bankruptcy" line replaces "Automatic loans".
- `westCoast.ts`: `westCoastFirst: null` already means "nobody". A sale sets it, and later moves must leave it alone.

### Game state (`src/stores/`)

- `PlayerProps`: add `bankruptcies` (a count) and `railyardCity`. Drop `automaticLoans` when old games load.
- `G.roundReport.debtService[player]`: add the shortfall and, once sold, the segments and prices. A bankruptcy with no sale yet is what the game waits for, so there's no separate list to keep in step.
- **New phase, `bankruptcy`,** between `play` and the next turn. Only the new `sellTrack` move is allowed in it, plus the playtest edit in case a player has left. It leads back to `play`, or to `game-end` if the final round has ended. `phaseConfig.ts` currently allows one fixed next phase, so `next` becomes able to depend on the game.
- `sellTrack(playerID, segments)`: the one move in play made by someone other than the current player.
- One function gives a player's ties so far (contracts minus bankruptcies). The 40-tie check, toolbar, player cards, delivery receipt, board app, turn log and bots all switch to it.

### Two places this could go wrong

- **Undo.** Each device saves a copy of the game when a turn starts, and Undo returns to it. That copy must be taken after the sales, on every device, or the next player's Undo would reverse Ben's sale. `App.tsx` refreshes it only when the turn changes, so it must also do so when the phase changes.
- **Two sales at once.** The server accepts one save and refuses the other. The refused device keeps its choices and sends the sale again by itself.

### Railyard city

- Buying a Railyard asks for a city with the same picker as the Hub, leaving out cities that have another player's Railyard.
- Home, the player card and the board's trays show "Railyard · Kansas City".
- The board app draws the Railyard from the game when its city is recorded, and the token can't be dragged. Older Railyards stay draggable.
- The Edit playtest dialog can set or change the city.

### Bots

- A bankrupt bot sells on the host's device. It gives up track its current contracts don't need first, and avoids losing the West Coast bonus if it can.
- Any of its engines left in a cut-off city moves to the nearest city in its network, by the same rule as players.
- Bots weigh going bankrupt at 5 ties plus the track lost, instead of 2 ties, when deciding whether to borrow. This includes their final-turn search.
- Bots record their Railyard city through the same move as players.
- Headless tournament games handle the new phase.

## Order of work

Each step is its own commit, with tests, and leaves the app working.

1. **Railyard city:** state, picker, labels, board, playtest edit, bots.
2. **Rules:** `bankruptcy.ts`, the ties function and the West Coast change.
3. **Switch over:** the phase, `sellTrack`, the sale sheet, the report, warnings and final scores, with the bots' sales. These ship together, so no version can get stuck waiting for a sale.
4. **Bots' judgment:** when to borrow to avoid bankruptcy.
5. **Docs:** the rulebook (Debt Service, End of the Game, Railyard, Fine Print, Glossary; Bankruptcy leaves Rules in Development), the Quick Reference, and the rules, phases, schema, board, bot and turn log guides. Then acknowledge the rules change for the bots.

## Testing

- **Rules:** each protection on its own and combined; loops, branches and dead ends; both examples above; ties in value; nothing to sell; the nearest city for an engine, including when two are equally near. A randomized test checks that every sale the sheet allows is accepted by the move, and that every one can be made one segment at a time.
- **Game flow:** one and two bankrupt players; the 41-to-36 case; negative ties; the final round; Undo after a sale; a refused save; reloading mid-sale; older games with and without recorded track.
- **Screens:** the sheet can't be closed; crossing out and restoring; the button's wording; the list turning off and on. I'll also play through a bankruptcy in the real app at phone size with two players.
- **Bots:** whole games with forced bankruptcies finish without stalling.

I'll ask before running a bot tournament. One would be useful after step 4, since 5 ties and lost track may change how much debt is worth taking on.

## Releasing it

Merging to `main` deploys it. Anyone with the app already open must reload, because the old version doesn't know the new phase. Merge between playtest sessions.
