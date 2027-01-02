/**
 * Player trays: the column beside the map with one card per player, in play order. Each card
 * has the player's money, a row per engine token (its type, cargo, and stats), the Railyard
 * while unplaced, the player's unfulfilled private and claimed market contracts, and a tag for
 * each upgrade bought (the Hub, Railyard and Regional Office included). Money, engine types, cargo and upgrades are read from G (players set them in the
 * player app); the board only places tokens. The token stays on its row at full color even
 * when on the map: it is the key to which token is which engine type.
 */
import React from 'react';
import { moneyValue, type Contract } from '../Contract';
import { deliveryTies, type DeliveryTies } from '../rules/deliveryTies';
import { formatTies, tiesSoFar } from '../utils/ties';
import { contractTieIcons } from '../shared/assets/icons';
import { useGameStore, type PlayerProps } from '../stores/gameStore';
import { commodityIcons } from '../shared/assets/icons';
import { EngineSegments } from '../components/EngineIcon';
import { Swatch } from './BoardChrome';
import type { BoardPlayer } from './boardPlayers';
import type { BoardState } from './boardOps';
import { upgradeLabels } from '../rules/upgradeLabels';
import {
  engineDistance,
  formatCommodity,
  getEngineType,
  isUpgradeId,
  type EngineTypeId,
} from './playerBoardData';
import { TokenIcon } from './TokenIcon';
import { sameToken, tokenCity, tokenId, tokenLabel, type TokenRef } from './tokens';
import { formatMoney, type BotTrayInfo } from './botNarration';

type TokenPointerDown = (token: TokenRef, event: React.PointerEvent<Element>) => void;

interface PlayerTraysProps {
  players: BoardPlayer[];
  /** Highlighted; null when nobody has a turn. */
  currentPlayer: string | null;
  /** Null until board state loads; every token is then shown in its tray. */
  board: BoardState | null;
  /** Token being dragged, shown dimmed in place */
  dragging: TokenRef | null;
  /** True while a dragged token would drop back into its tray */
  dropTarget: boolean;
  /** Null when tokens can't be moved yet (board state not ready) */
  onTokenPointerDown: TokenPointerDown | null;
  /** Narration for players who are bots, by playerID. */
  bots?: Record<string, BotTrayInfo>;
}

/** Decorative: always shown next to the commodity's name. */
function CommodityIcon({ commodity }: { commodity: string }): React.ReactElement {
  return <img className="boardCommodityIcon" src={(commodityIcons as Record<string, string>)[commodity]} alt="" />;
}

const NO_ENGINES: PlayerProps['engines'] = [null, null];
const NO_CARGO: PlayerProps['cargo'] = [null, null];

interface TrayTokenButtonProps {
  token: TokenRef;
  player: BoardPlayer;
  dragging: TokenRef | null;
  onTokenPointerDown: TokenPointerDown | null;
}

function TrayTokenButton({ token, player, dragging, onTokenPointerDown }: TrayTokenButtonProps): React.ReactElement {
  return (
    <button
      type="button"
      className={`boardTray__token${sameToken(dragging, token) ? ' boardTray__token--dragging' : ''}`}
      aria-label={`${player.name}'s ${tokenLabel(token)}`}
      title={`${tokenLabel(token)}: drag onto a city`}
      data-token={tokenId(token)}
      disabled={!onTokenPointerDown}
      onPointerDown={onTokenPointerDown ? (event) => onTokenPointerDown(token, event) : undefined}
    >
      <TokenIcon token={token} player={player} />
    </button>
  );
}

interface EngineRowProps {
  player: BoardPlayer;
  token: TokenRef;
  engineType: EngineTypeId | null;
  cargo: string | null;
  city: string | null;
  hasServiceYard: boolean;
  dragging: TokenRef | null;
  onTokenPointerDown: TokenPointerDown | null;
}

function EngineRow({
  player,
  token,
  engineType,
  cargo,
  city,
  hasServiceYard,
  dragging,
  onTokenPointerDown,
}: EngineRowProps): React.ReactElement {
  const engine = engineType ? getEngineType(engineType) : null;
  const label = tokenLabel(token);
  // For reading only; the board does not limit how far a token moves.
  const distance = engine ? engineDistance(engine.id, hasServiceYard) : null;
  return (
    <div className="boardEngine" role="group" aria-label={`${player.name}'s ${label}`}>
      {city === null ? (
        <TrayTokenButton token={token} player={player} dragging={dragging} onTokenPointerDown={onTokenPointerDown} />
      ) : (
        <span className="boardTray__token boardTray__token--placed" title={`${label} on ${city}`}>
          <TokenIcon token={token} player={player} />
        </span>
      )}
      <div className="boardEngine__details">
        <div className="boardEngine__head">
          <span className={`boardEngine__type${engine ? '' : ' boardEngine__type--none'}`}>
            {engine?.name ?? 'No engine'}
          </span>
          {engine && (
            <span
              className={`boardEngine__cargo${cargo ? '' : ' boardEngine__cargo--none'}`}
              aria-label={`Cargo: ${cargo ? formatCommodity(cargo) : 'none'}`}
            >
              {cargo && <CommodityIcon commodity={cargo} />}
              <span>{cargo ? formatCommodity(cargo) : '(none)'}</span>
            </span>
          )}
        </div>
        {(distance || city) && (
          <p className="boardEngine__stats">
            {distance && (
              <span>
                <EngineSegments count={distance.base} bonus={distance.bonus} />
              </span>
            )}
            {distance && city && <span aria-hidden="true">·</span>}
            {city && <span>{city}</span>}
          </p>
        )}
      </div>
    </div>
  );
}

/** The player's upgrades as tags, as on the player app's Home. Nothing at all until they buy one. */
function UpgradeTags({ player, labels }: { player: BoardPlayer; labels: string[] }): React.ReactElement | null {
  if (labels.length === 0) return null;
  return (
    <ul className="boardUpgrades" aria-label={`${player.name}'s upgrades`}>
      {labels.map((label) => (
        <li key={label} className="boardUpgrades__tag">
          {label}
        </li>
      ))}
    </ul>
  );
}

/** Private contracts first, then market; oldest first within each. */
function activeContracts(contracts: readonly Contract[], playerID: string): Contract[] {
  return contracts
    .filter((c) => c.playerID === playerID && !c.fulfilled)
    .sort((a, b) => (a.type === b.type ? a.creationTime - b.creationTime : a.type === 'private' ? -1 : 1));
}

function TieCount({ ties }: { ties: number }): React.ReactElement {
  const label = `${formatTies(ties)} railroad ${ties === 1 ? 'tie' : 'ties'}`;
  return (
    <span className="boardTray__ties" title={label} aria-label={label}>
      {formatTies(ties)} RR ties
    </span>
  );
}

/** A contract's tie value, as the app's tie icon, after "2 + 1" when a Commodities Exchange adds one. */
function ContractTies({ base, bonus }: DeliveryTies): React.ReactElement {
  const ties = base + bonus;
  const label = `${ties} railroad ${ties === 1 ? 'tie' : 'ties'}`;
  return (
    <>
      {bonus > 0 && (
        <span className="boardContracts__tieSum" aria-hidden="true">
          {base} + {bonus}
        </span>
      )}
      <img
        className="boardContracts__ties"
        src={(contractTieIcons as Record<string, string>)[String(ties)]}
        alt={label}
        title={label}
      />
    </>
  );
}

/** The player's unfulfilled private and claimed market contracts, read from G. */
function ContractList({ player, props, contracts }: { player: BoardPlayer; props?: PlayerProps; contracts: Contract[] }): React.ReactElement {
  return (
    <section className="boardContracts" aria-label={`${player.name}'s contracts`}>
      {contracts.length > 0 ? (
        <ul className="boardContracts__list">
          {contracts.map((contract) => (
            <li key={contract.id} className="boardContracts__item">
              <CommodityIcon commodity={contract.commodity} />
              <span className="boardContracts__route">
                {formatCommodity(contract.commodity)} to {contract.destinationKey}
                {contract.type === 'market' && ' (M)'}
              </span>
              <span className="boardContracts__value">${moneyValue(contract) / 1000}K</span>
              <ContractTies {...deliveryTies(contract, props)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="boardContracts__none">No contracts</p>
      )}
    </section>
  );
}

/** A bot's narration: its latest turn's moves, and whether the host's app is running it. */
function BotTurn({ player, info }: { player: BoardPlayer; info: BotTrayInfo }): React.ReactElement {
  return (
    <section className="boardBot" aria-label={`${player.name}'s narration`}>
      {info.waiting && (
        <p className="boardBot__waiting" role="status">
          Waiting for the host's app
        </p>
      )}
      {info.lines.length > 0 ? (
        <ul className="boardBot__lines">
          {info.lines.map((text, index) => (
            <li key={index} className="boardBot__line">
              {text}
            </li>
          ))}
        </ul>
      ) : (
        !info.waiting && <p className="boardBot__none">{info.played ? 'No moves' : 'No turns yet'}</p>
      )}
    </section>
  );
}

export function PlayerTrays({
  players,
  currentPlayer,
  board,
  dragging,
  dropTarget,
  onTokenPointerDown,
  bots,
}: PlayerTraysProps): React.ReactElement {
  const contracts = useGameStore((state) => state.G.contracts);
  const gamePlayers = useGameStore((state) => state.G.players);
  const trayColumnRef = React.useRef<HTMLElement>(null);

  return (
    <>
      <aside
        ref={trayColumnRef}
        className={`boardTrays${dropTarget ? ' boardTrays--dropTarget' : ''}`}
        aria-label="Player trays"
        data-token-drop="tray"
      >
        {players.map((player) => {
          const props = gamePlayers.find(([id]) => id === player.id)?.[1];
          const engineTypes = props?.engines ?? NO_ENGINES;
          const cargo = props?.cargo ?? NO_CARGO;
          const upgrades = (props?.upgrades ?? []).filter(isUpgradeId);
          const railyard: TokenRef = { kind: 'railyard', playerID: player.id };
          return (
            <section
              key={player.id}
              className={`boardTray${player.id === currentPlayer ? ' boardTray--current' : ''}`}
              aria-label={`${player.name}'s tray`}
            >
              <header className="boardTray__header">
                <span className="boardTray__name">
                  <Swatch color={player.color} /> {player.name}
                  <TieCount ties={tiesSoFar({ contracts, players: gamePlayers }, player.id)} />
                  {props && (
                    <>
                      <span className="boardTray__separator" aria-hidden="true">·</span>
                      <span className="boardTray__money">{formatMoney(props)}</span>
                    </>
                  )}
                </span>
                {tokenCity(board, railyard) === null && (
                  <TrayTokenButton
                    token={railyard}
                    player={player}
                    dragging={dragging}
                    onTokenPointerDown={onTokenPointerDown}
                  />
                )}
              </header>
              {bots?.[player.id] && <BotTurn player={player} info={bots[player.id]} />}
              {([0, 1] as const).map((slot) => {
                const token: TokenRef = { kind: 'engine', playerID: player.id, slot };
                return (
                  <EngineRow
                    key={slot}
                    player={player}
                    token={token}
                    engineType={engineTypes[slot]}
                    cargo={cargo[slot]}
                    city={tokenCity(board, token)}
                    hasServiceYard={upgrades.includes('service-yard')}
                    dragging={dragging}
                    onTokenPointerDown={onTokenPointerDown}
                  />
                );
              })}
              <ContractList player={player} props={props} contracts={activeContracts(contracts, player.id)} />
              {props && <UpgradeTags player={player} labels={upgradeLabels(props)} />}
            </section>
          );
        })}
      </aside>
    </>
  );
}
