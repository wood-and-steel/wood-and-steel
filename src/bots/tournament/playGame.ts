/**
 * One headless bot-only game (docs/BOT_PLAN.md, Tournament): every seat is a bot, playing through
 * the real runner, heuristic, moves, and store, until someone reaches 40 game-end ties (from contracts) or the
 * round limit. Math.random (contract offers, independent railroads) is seeded per game.
 */
import { marketAccessDistance, marketTableauSize, railroadTieValue } from '../../Contract';
import { initializeIndependentRailroads } from '../../independentRailroads';
import { generateMarketContract, endTurn } from '../../stores/gameActions';
import { openMarketContracts } from '../../stores/marketExpiration';
import { useGameStore, type GameState } from '../../stores/gameStore';
import { getPlayerAvatarColorForIndex } from '../../utils/playerAvatar';
import { newPlayerProps } from '../../stores/playerDefaults';
import { LEDGER_LABELS } from '../../rules/finance';
import { GAME_END_TIES } from '../engine/rulesData';
import { tieBreakdown } from '../engine/scoring';
import { buildWorld, engineLevel, type BotWorld } from '../engine/world';
import { heuristicPolicy } from '../heuristic/policy';
import type { StrategyId } from '../heuristic/strategies';
import type { Policy } from '../policy';
import { createRng } from '../rng';
import { runBotTurn } from '../runner/runTurn';
import { createBotRecord, emptyBotStates, type BotStates } from '../state/botStates';
import { BOT_NAMES } from '../names';
import { STARTING_CITY_PAIRS } from '../../data/startingRoutes';
import { createMemoryPorts } from './memoryPorts';

export interface GameOptions {
  strategies: StrategyId[];
  seed: number;
  maxRounds?: number;
  /** Market contracts put on the table when play starts; defaults to the full tableau for the player count. */
  markets?: number;
  policy?: Policy;
  /** Play in seat order (seat 0 first) instead of a seeded shuffle. */
  fixedOrder?: boolean;
  /** A starting pair for each seat, taken in place of the bot's own choice (a legal set: no shared city). */
  startingPairs?: [string, string][];
  /** Extra starting cash by starting pair ("City A–City B"), added when play starts. An experiment, not a rule. */
  startingCashBonus?: Record<string, number>;
}

export interface SeatResult {
  playerID: string;
  strategy: StrategyId;
  /** Starting pair, as "City A–City B". */
  startingPair: string;
  /** Place in the turn order at the start of the game (0 is first). */
  turnPosition: number;
  /** Ties the starting contract was worth (null: none was found). */
  startingContractTies: number | null;
  /** The starting contract, as "commodity to city", and the round it was fulfilled (null: never). */
  startingContract: string;
  startingContractRound: number | null;
  /** Final ties including end-of-game bonuses. */
  ties: number;
  fulfillmentTies: number;
  deliveries: number;
  /** Fulfilled market contracts. */
  marketDeliveries: number;
  /** Average over rounds of marketAccessDistance (segments to the nearest open market commodity). */
  marketAccess: number;
  cash: number;
  debt: number;
  bestEngine: string | null;
  upgrades: string[];
  hub: boolean;
  railyard: boolean;
  regionalOffice: boolean;
  exchange: boolean;
  routes: number;
  acquisitions: number;
  borrows: number;
  redraws: number;
  /** Turns in which the bot did nothing. */
  idleTurns: number;
  /** Turns that failed (the runner threw) and were ended for it. */
  errors: number;
  won: boolean;
  /** Round in which the seat first had 20 and 40 game-end ties from contracts (null: never). */
  roundTo20: number | null;
  roundTo40: number | null;
  /** Fulfillment ties per round played. */
  tiesPerRound: number;
  /** Round the seat bought its second engine (null: never). */
  secondEngineRound: number | null;
  /** Run Trains actions taken, those that moved both engines, and Roundhouse relays. */
  runActions: number;
  runBoth: number;
  relays: number;
  /** Money by round of play (index 0 is round 1): balances at the round's end, flows during it. */
  money: RoundMoney[];
}

/** One seat's money in one round, from the turn ledger (every change to cash or debt is in it). */
export interface RoundMoney {
  round: number;
  /** Cash and debt once the round's last turn ended. */
  cash: number;
  debt: number;
  /** Paid for track, engines, upgrades, and railroad acquisitions. */
  spent: number;
  /** Gross delivery payouts (contract value and bonuses, before debt service). */
  contractIncome: number;
  debtService: number;
  borrowed: number;
  repaid: number;
}

export interface GameResult {
  seed: number;
  /** Rounds played (a round the last seat ended is done; the next one isn't counted until it starts). */
  rounds: number;
  /** Someone reached 40 game-end ties from contracts (otherwise the round limit ended it). */
  finished: boolean;
  /** Average over rounds of the worst-served minus the best-served seat's marketAccessDistance. */
  marketAccessGap: number;
  seats: SeatResult[];
}

/** G with extra cash for each player whose starting pair has a bonus (the starting pairs experiment). */
export function withStartingCashBonus(G: GameState, pairOf: Record<string, string>, bonus: Record<string, number>): GameState {
  return {
    ...G,
    players: G.players.map(([id, props]) => [id, { ...props, cash: props.cash + (bonus[pairOf[id]] ?? 0) }]),
  };
}

/** The starting pair among a seat's active cities. */
function startingPairOf(activeCities: string[]): string {
  const active = new Set(activeCities);
  const pair = STARTING_CITY_PAIRS.find(([a, b]) => active.has(a) && active.has(b));
  return pair ? `${pair[0]}–${pair[1]}` : '';
}

function fulfillmentTiesOf(G: GameState, playerID: string): number {
  return G.contracts.filter((c) => c.playerID === playerID && c.fulfilled).reduce((s, c) => s + railroadTieValue(c), 0);
}

/** Ties that count toward ending the game: from fulfilled contracts only. */
function gameEndTiesOf(G: GameState, playerID: string): number {
  return fulfillmentTiesOf(G, playerID);
}

export async function playGame({ strategies, seed, maxRounds = 80, markets, policy = heuristicPolicy, fixedOrder = false, startingPairs, startingCashBonus }: GameOptions): Promise<GameResult> {
  const random = createRng(seed);
  const realRandom = Math.random;
  Math.random = () => random.next();
  try {
    const n = strategies.length;
    const ids = strategies.map((_, i) => String(i));
    const order = fixedOrder ? [...ids] : [...ids].sort(() => random.next() - 0.5);
    if (startingPairs && startingPairs.length !== n) throw new Error('startingPairs needs one pair a seat');
    const names = [...BOT_NAMES].sort(() => random.next() - 0.5).slice(0, n);

    useGameStore.getState().resetState(n);
    useGameStore.setState({
      G: {
        contracts: [],
        players: ids.map((id, i) => [
          id,
          newPlayerProps(`${names[i]} 🤖`, getPlayerAvatarColorForIndex(i)),
        ]),
        independentRailroads: initializeIndependentRailroads(),
        byodGameStarted: true,
      },
      ctx: { phase: 'setup', currentPlayer: order[0], numPlayers: n, playOrder: order, playOrderPos: 0, turn: 0, round: 0 },
    });

    const states: BotStates = emptyBotStates();
    ids.forEach((id, i) => {
      states.bots[id] = createBotRecord({ name: names[i], strategy: strategies[i] }, (seed * 31 + i * 7919) >>> 0);
    });
    const ports = createMemoryPorts(states);

    // Tally every decision (the bot's own log keeps only its last 20 turns).
    const tally: Record<string, Record<string, number>> = Object.fromEntries(ids.map((id) => [id, {}]));
    const idle: Record<string, number> = {};
    let acted = false;
    const secondEngine: Record<string, number> = {};
    const counting: Policy = (world, rng) => {
      let decision = policy(world, rng);
      if (startingPairs && decision.action.type === 'chooseStartingCities') {
        const pair = startingPairs[ids.indexOf(world.playerID)];
        decision = { ...decision, action: { type: 'chooseStartingCities', pair: [pair[0], pair[1]] } };
      }
      const action = decision.action;
      const type = action.type;
      const counts = tally[world.playerID];
      counts[type] = (counts[type] ?? 0) + 1;
      if (action.type === 'runTrains') {
        if (action.runs.length === 2) counts.runBoth = (counts.runBoth ?? 0) + 1;
        if (action.roundhouse) counts.relay = (counts.relay ?? 0) + 1;
      }
      if (action.type === 'buyEngine' && action.city !== undefined && secondEngine[world.playerID] === undefined) {
        secondEngine[world.playerID] = world.round;
      }
      if (type !== 'endTurn') acted = true;
      return decision;
    };

    // Market fairness probe: sample every seat's access to the open market once a round.
    const accessSum: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
    let accessSamples = 0;
    let gapSum = 0;
    let sampledRound = -1;
    const sampleMarketAccess = (G: GameState) => {
      const open = openMarketContracts(G.contracts);
      if (open.length === 0) return;
      const distances = ids.map((id) => {
        const props = G.players.find(([pid]) => pid === id)![1];
        return marketAccessDistance(props.activeCities, open);
      });
      if (distances.some((d) => !Number.isFinite(d))) return;
      ids.forEach((id, i) => (accessSum[id] += distances[i]));
      gapSum += Math.max(...distances) - Math.min(...distances);
      accessSamples += 1;
    };

    // Pace: the round each seat first reaches 20 and 40 game-end ties.
    const reached: Record<number, Record<string, number>> = { 20: {}, 40: {} };
    const notePace = (G: GameState, round: number) => {
      for (const id of ids) {
        const ties = gameEndTiesOf(G, id);
        for (const mark of [20, 40]) if (ties >= mark && reached[mark][id] === undefined) reached[mark][id] = round;
      }
    };

    // Money by round: each new turn-ledger entry, sorted by kind, in the round being played.
    let moneyRound = 0;
    const money: Record<string, Record<number, RoundMoney>> = Object.fromEntries(ids.map((id) => [id, {}]));
    const moneyOf = (id: string, round: number): RoundMoney =>
      (money[id][round] ??= { round, cash: 0, debt: 0, spent: 0, contractIncome: 0, debtService: 0, borrowed: 0, repaid: 0 });
    const unsubscribe = useGameStore.subscribe((state, prev) => {
      const ledger = state.G.turnLedger;
      if (!ledger || ledger === prev.G.turnLedger || moneyRound < 1) return;
      const earlier = prev.G.turnLedger?.playerID === ledger.playerID ? prev.G.turnLedger.entries.length : 0;
      const row = moneyOf(ledger.playerID, moneyRound);
      for (const { label, amount } of ledger.entries.slice(earlier)) {
        if (label.startsWith('Delivered')) row.contractIncome += amount;
        else if (label === LEDGER_LABELS.debtService) row.debtService -= amount;
        else if (label === LEDGER_LABELS.borrowed) row.borrowed += amount;
        else if (label === LEDGER_LABELS.repaid) row.repaid -= amount;
        else if (amount < 0) row.spent -= amount;
      }
    });

    let marketsPlaced = false;
    const startingTies: Record<string, number> = {};
    const startingPairNames: Record<string, string> = {};
    const startingContract: Record<string, { id: string; label: string }> = {};
    const startingContractRound: Record<string, number> = {};
    const errors: Record<string, number> = {};
    const maxTurns = maxRounds * n + n;
    for (let t = 0; t < maxTurns; t++) {
      const { ctx, G } = useGameStore.getState();
      if (ctx.phase === 'play' && !marketsPlaced) {
        // Each seat's starting contract is its only contract until play starts.
        for (const id of ids) {
          const first = G.contracts.find((c) => c.playerID === id);
          if (first) {
            startingTies[id] = railroadTieValue(first);
            startingContract[id] = { id: first.id, label: `${first.commodity} to ${first.destinationKey}` };
          }
          startingPairNames[id] = startingPairOf(G.players.find(([pid]) => pid === id)![1].activeCities);
        }
        if (startingCashBonus) useGameStore.setState({ G: withStartingCashBonus(G, startingPairNames, startingCashBonus) });
        for (let m = 0; m < (markets ?? marketTableauSize(n)); m++) generateMarketContract();
        marketsPlaced = true;
      }
      // The rulebook's game end: once a seat has 40 ties, the round is played out, then play stops.
      if (ctx.phase === 'game-end') break;
      if (ctx.phase === 'play' && ctx.round !== sampledRound) {
        sampledRound = ctx.round ?? -1;
        // Read the store again: opening the market above changed it after G was read.
        sampleMarketAccess(useGameStore.getState().G);
      }
      const player = ctx.currentPlayer;
      // Copied, not read from ctx later: the round-end hook advances ctx.round in place.
      const turnRound = ctx.round ?? 0;
      const turnPhase = ctx.phase;
      moneyRound = turnPhase === 'play' ? turnRound : 0;
      acted = false;
      try {
        await runBotTurn({ playerID: player, ports, policy: counting, paceMs: 0 });
        if (!acted && turnPhase === 'play') idle[player] = (idle[player] ?? 0) + 1;
      } catch (e) {
        errors[player] = (errors[player] ?? 0) + 1;
        if (useGameStore.getState().ctx.currentPlayer === player) endTurn();
        if (errors[player] === 1) console.error(`[tournament] seed ${seed}, player ${player}:`, e instanceof Error ? e.message : e);
      }
      // The round the turn was played in: the last seat's End turn has already moved ctx to the next.
      if (turnPhase === 'play') {
        const after = useGameStore.getState().G;
        notePace(after, turnRound);
        for (const [id, props] of after.players) Object.assign(moneyOf(id, turnRound), { cash: props.cash, debt: props.debt });
        for (const id of ids) {
          const start = startingContract[id];
          if (start && startingContractRound[id] === undefined && after.contracts.some((c) => c.id === start.id && c.fulfilled)) {
            startingContractRound[id] = turnRound;
          }
        }
      }
    }

    unsubscribe();
    const { G, ctx } = useGameStore.getState();
    // Rounds played: once the last seat has ended a round, ctx is already on the next, unplayed one.
    const roundsPlayed = Math.max(0, (ctx.round ?? 0) - (ctx.playOrderPos === 0 ? 1 : 0));
    const finished = ids.some((id) => gameEndTiesOf(G, id) >= GAME_END_TIES);
    const board = ports.boardState();
    const records = ports.botStates().bots;
    const seats: SeatResult[] = ids.map((id, i) => {
      const record = records[id];
      const world: BotWorld = buildWorld({ G, ctx, board, bot: record, playerID: id });
      const props = G.players.find(([pid]) => pid === id)![1];
      const types = props.engines.filter((t): t is NonNullable<typeof t> => t !== null);
      const best = types.sort((a, b) => engineLevel(b) - engineLevel(a))[0] ?? null;
      return {
        playerID: id,
        strategy: strategies[i],
        startingPair: startingPairNames[id] ?? '',
        turnPosition: order.indexOf(id),
        startingContractTies: startingTies[id] ?? null,
        startingContract: startingContract[id]?.label ?? '',
        startingContractRound: startingContractRound[id] ?? null,
        ties: tieBreakdown(world).total,
        fulfillmentTies: fulfillmentTiesOf(G, id),
        deliveries: G.contracts.filter((c) => c.playerID === id && c.fulfilled).length,
        marketDeliveries: G.contracts.filter((c) => c.playerID === id && c.fulfilled && c.type === 'market').length,
        marketAccess: accessSamples ? accessSum[id] / accessSamples : 0,
        cash: props.cash,
        debt: props.debt,
        bestEngine: best,
        upgrades: props.upgrades.filter((u) => u !== 'railyard'),
        hub: props.hubCity !== null,
        railyard: !!board?.railyards[id],
        regionalOffice: props.regionalOffice !== null,
        exchange: props.exchangeCommodity !== null,
        routes: Object.values(board?.track ?? {}).filter((o) => o.includes(id)).length,
        acquisitions: tally[id].acquireRailroad ?? 0,
        borrows: tally[id].borrow ?? 0,
        redraws: tally[id].redrawPrivateContract ?? 0,
        idleTurns: idle[id] ?? 0,
        errors: errors[id] ?? 0,
        won: false,
        roundTo20: reached[20][id] ?? null,
        roundTo40: reached[40][id] ?? null,
        tiesPerRound: fulfillmentTiesOf(G, id) / Math.max(1, roundsPlayed),
        secondEngineRound: secondEngine[id] ?? null,
        runActions: tally[id].runTrains ?? 0,
        runBoth: tally[id].runBoth ?? 0,
        relays: tally[id].relay ?? 0,
        money: Object.values(money[id]).sort((a, b) => a.round - b.round),
      };
    });
    const top = Math.max(...seats.map((s) => s.ties));
    const winners = seats.filter((s) => s.ties === top);
    // Ties split the win; break exact ties by fulfillment ties.
    const bestFulfillment = Math.max(...winners.map((s) => s.fulfillmentTies));
    for (const s of winners) s.won = s.fulfillmentTies === bestFulfillment;
    return { seed, rounds: roundsPlayed, finished, marketAccessGap: accessSamples ? gapSum / accessSamples : 0, seats };
  } finally {
    Math.random = realRandom;
  }
}
