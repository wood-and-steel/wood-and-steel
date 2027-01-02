/**
 * Settles one bot's bankruptcy through the ports: it sells track, then moves its engines out of the
 * cities that cut off. Done between rounds, when nobody has a turn, so it keeps no step in
 * bot_states: after a reload, whatever G and the board don't show yet is done again.
 */
import { pendingShortfall } from '../../rules/bankruptcy';
import { westCoastFirst } from '../../rules/westCoast';
import { list, money, routeLabel, slotLabel } from '../engine/narration';
import { networkCities } from '../engine/network';
import { buildWorld, type BotWorld } from '../engine/world';
import { cityForEngine, trackToSell } from '../heuristic/bankruptcy';
import type { BotPorts } from '../ports';
import type { EngineSlot } from '../../board/boardOps';
import type { BotRecord } from '../state/botStates';

async function worldFor(ports: BotPorts, playerID: string, bot: BotRecord): Promise<BotWorld> {
  const { G, ctx } = ports.game.getState();
  return buildWorld({ G, ctx, board: await ports.board.load(), bot, playerID });
}

/** Add lines to the bot's latest turn, which is the one the board shows. */
async function narrate(ports: BotPorts, playerID: string, lines: string[]): Promise<void> {
  await ports.bots.update((states) => {
    const record = states.bots[playerID];
    const last = record?.log[record.log.length - 1];
    if (!last) return states;
    const log = [...record.log.slice(0, -1), { ...last, lines: [...last.lines, ...lines] }];
    return { ...states, bots: { ...states.bots, [playerID]: { ...record, log } } };
  });
}

/** Move the bot's engines out of cities its last sale cut off. Does nothing once they have. */
export async function moveCutOffEngines(ports: BotPorts, playerID: string): Promise<void> {
  const cutOff = ports.game.getState().G.roundReport?.debtService?.[playerID]?.cutOff;
  if (!cutOff) return;
  const bot = (await ports.bots.load())?.bots[playerID];
  if (!bot) return;
  const world = await worldFor(ports, playerID, bot);
  const network = networkCities(world);
  const lines: string[] = [];
  for (const slot of [0, 1] as EngineSlot[]) {
    const at = world.board.engines[playerID]?.[slot];
    const gone = cutOff.find(({ city }) => city === at && !network.has(city));
    const city = gone && cityForEngine(gone, bot.plan);
    if (!city) continue;
    await ports.board.apply({ type: 'moveEngine', playerID, slot, city });
    lines.push(`Moved ${slotLabel(slot)} engine from ${at} to ${city}`);
  }
  if (lines.length > 0) await narrate(ports, playerID, lines);
}

/** Sell a bankrupt bot's track, if it still has to. */
export async function runBotSale(ports: BotPorts, playerID: string): Promise<void> {
  await ports.game.settle();
  const { G } = ports.game.getState();
  const shortfall = pendingShortfall(G, playerID);
  if (shortfall !== null) {
    const bot = (await ports.bots.load())?.bots[playerID];
    if (!bot) throw new Error(`No bot record for player ${playerID}.`);
    const segments = trackToSell(await worldFor(ports, playerID, bot), shortfall, westCoastFirst(G) === playerID);
    await ports.game.sellTrack(playerID, segments);
    // The board draws recorded track from G; its own copy is kept in step, as when a bot builds.
    for (const routeKey of segments) await ports.board.apply({ type: 'unclaimRoute', routeKey, playerID });
    const charge = ports.game.getState().G.roundReport?.debtService?.[playerID];
    const lines = [`Bankrupt: ${money(shortfall)} short of debt service`];
    if (segments.length > 0) lines.push(`Sold ${list(segments.map(routeLabel))}`);
    if (charge?.borrowed) lines.push(`Added ${money(charge.borrowed)} to debt`);
    await narrate(ports, playerID, lines);
  }
  await moveCutOffEngines(ports, playerID);
}
