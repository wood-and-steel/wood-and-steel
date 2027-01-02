import React from "react";
import { commodities, cities, routes } from "../data";
import type { GameState, GameContext } from "../stores/gameStore";
import type { Moves } from "../stores/moves";
import { ENGINE_TYPES, UPGRADES, type EngineTypeId, type PlayerUpgradeId } from "../rules/playerBoard";
import { monopolizableCommodities } from "../rules/engines";
import { EngineSlotIcon } from "./EngineIcon";
import { pendingShortfall, shortfallLoan } from "../rules/bankruptcy";
import { formatMoney } from "../utils/money";
import { segmentName } from "../utils/segmentName";
import { Sheet } from "./Sheet";

export interface EditPlaytestDialogProps {
  isOpen: boolean;
  onClose: () => void;
  G: GameState;
  ctx: GameContext;
  moves: Moves;
}

/** Upgrades kept in `upgrades` (the Hub and Regional Office have their own fields). */
const BOARD_UPGRADES: { id: PlayerUpgradeId; name: string }[] = [
  ...UPGRADES.map((u) => ({ id: u.id as PlayerUpgradeId, name: u.name })),
  { id: "railyard", name: "Railyard" },
];

/** What to add to and remove from a list, rather than the whole list, so changes made meanwhile are kept. */
interface ListEdits {
  added: string[];
  removed: string[];
}
const NO_EDITS: ListEdits = { added: [], removed: [] };

const applyEdits = (saved: readonly string[], { added, removed }: ListEdits): string[] => [
  ...saved.filter((item) => !removed.includes(item)),
  ...added.filter((item) => !saved.includes(item)),
];

interface EditListProps {
  id: string;
  label: string;
  addLabel: string;
  addPrompt: string;
  /** The saved list with the edits applied. */
  items: readonly string[];
  /** What can be added. */
  options: readonly string[];
  nameOf?: (item: string) => string;
  edits: ListEdits;
  onEdit: (edits: ListEdits) => void;
}

/** A list with a Remove button on each item, and a menu that adds to it. */
function EditList({
  id,
  label,
  addLabel,
  addPrompt,
  items,
  options,
  nameOf = (item) => item,
  edits,
  onEdit,
}: EditListProps): React.ReactElement {
  const listRef = React.useRef<HTMLDivElement>(null);
  const add = (item: string) =>
    onEdit({ added: [...edits.added, item], removed: edits.removed.filter((other) => other !== item) });
  const remove = (item: string) => {
    listRef.current?.focus(); // The button pressed is about to go
    onEdit({ added: edits.added.filter((other) => other !== item), removed: [...edits.removed, item] });
  };
  return (
    <>
      <div className="editPlaytestDialog__row">
        <span className="editPlaytestDialog__label" id={`${id}-label`}>
          <b>{label}</b>
        </span>
        <div className="editPlaytestDialog__list" ref={listRef} tabIndex={-1} role="group" aria-labelledby={`${id}-label`}>
          {items.map((item) => (
            <div key={item} className="editPlaytestDialog__item">
              <span>{nameOf(item)}</span>
              {/* A player always has cities and track, so the last one stays until another is added. */}
              <button
                type="button"
                className="plainButton sheet__iconButton"
                aria-label={`Remove ${nameOf(item)}`}
                disabled={items.length === 1}
                onClick={() => remove(item)}
              >
                <svg className="sheet__icon" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M3 3l10 10M13 3 3 13" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      </div>
      <div className="editPlaytestDialog__row">
        <label htmlFor={`${id}-add`} className="editPlaytestDialog__label">
          <b>{addLabel}</b>
        </label>
        <select id={`${id}-add`} value="" onChange={(e) => add(e.target.value)} className="editPlaytestDialog__select">
          <option value="">{addPrompt}</option>
          {options.map((item) => (
            <option key={item} value={item}>
              {nameOf(item)}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

/**
 * Dialog component for playtest editing. Allows correcting any player's money, engines and
 * upgrades (for games started before the app tracked them), cities, and track (in games that
 * record it, when it doesn't match the table), and creating manual contracts. A sheet, so it closes with its Close button, the backdrop or Escape and
 * keeps keyboard focus inside it while open.
 */
export function EditPlaytestDialog({
  isOpen,
  onClose,
  G,
  ctx,
  moves,
}: EditPlaytestDialogProps): React.ReactElement | null {
  const [selectedCommodity, setSelectedCommodity] = React.useState("");
  const [selectedDestination, setSelectedDestination] = React.useState("");
  const [selectedType, setSelectedType] = React.useState("Private");
  const [boardPlayer, setBoardPlayer] = React.useState("");
  const [cashK, setCashK] = React.useState("");
  const [debtK, setDebtK] = React.useState("");
  const [light, setLight] = React.useState("");
  const [dark, setDark] = React.useState("");
  const [owned, setOwned] = React.useState<string[]>([]);
  const [exchange, setExchange] = React.useState("");
  const [railyardCity, setRailyardCity] = React.useState("");
  const [skipSale, setSkipSale] = React.useState(false);
  const [cityEdits, setCityEdits] = React.useState(NO_EDITS);
  const [trackEdits, setTrackEdits] = React.useState(NO_EDITS);
  /** Field ids, unique on the page. */
  const id = React.useId();
  /** The board as loaded when the player was chosen, so Save sends only the fields changed since. */
  const loadedBoard = React.useRef<{ cashK: string; debtK: string; light: string; dark: string; owned: string[]; exchange: string; railyardCity: string } | null>(null);

  const commodityNames = Array.from(commodities.keys()).sort();
  const cityNames = Array.from(cities.keys()).sort();

  React.useEffect(() => {
    if (isOpen) {
      setSelectedCommodity("");
      setSelectedDestination("");
      setSelectedType("Private");
      // Players change between openings; choosing a player again loads their current board.
      setBoardPlayer("");
    }
  }, [isOpen]);

  /** Load a player's current board into the fix-up fields. */
  const selectBoardPlayer = (id: string) => {
    setBoardPlayer(id);
    setSkipSale(false);
    setCityEdits(NO_EDITS);
    setTrackEdits(NO_EDITS);
    const props = G.players.find(([pid]) => pid === id)?.[1];
    if (!props) return;
    const board = {
      cashK: String(props.cash / 1000),
      debtK: String(props.debt / 1000),
      light: props.engines[0] ?? "",
      dark: props.engines[1] ?? "",
      owned: [...props.upgrades],
      exchange: props.exchangeCommodity ?? "",
      railyardCity: props.railyardCity ?? "",
    };
    loadedBoard.current = board;
    setCashK(board.cashK);
    setDebtK(board.debtK);
    setLight(board.light);
    setDark(board.dark);
    setOwned(board.owned);
    setExchange(board.exchange);
    setRailyardCity(board.railyardCity);
  };

  if (!isOpen) return null;

  const saved = G.players.find(([pid]) => pid === boardPlayer)?.[1];
  /** What a bankrupt player still has to sell track for. */
  const shortfall = pendingShortfall(G, boardPlayer);
  const activeCities = applyEdits(saved?.activeCities ?? [], cityEdits);
  // Undefined in games that don't record track, which can't be corrected.
  const track = saved?.track && applyEdits(saved.track, trackEdits);
  const railroadTrack = new Set(Object.values(G.independentRailroads).flatMap((r) => r.routes.map(({ key }) => key)));

  // Sends only what was edited, so money that changed while the dialog was open (Loans can open
  // over it) isn't put back to the values loaded when the player was chosen.
  const handleSaveBoard = () => {
    const loaded = loadedBoard.current;
    if (!boardPlayer || !loaded) return;
    const board: Parameters<typeof moves.setPlayerBoard>[1] = {};
    if (cashK !== loaded.cashK) board.cash = Number(cashK) * 1000;
    if (debtK !== loaded.debtK) board.debt = Number(debtK) * 1000;
    if (light !== loaded.light || dark !== loaded.dark) {
      board.engines = [(light || null) as EngineTypeId | null, (dark || null) as EngineTypeId | null];
    }
    const exchangeNow = owned.includes("commodities-exchange") ? exchange : "";
    const exchangeLoaded = loaded.owned.includes("commodities-exchange") ? loaded.exchange : "";
    if ([...owned].sort().join() !== [...loaded.owned].sort().join() || exchangeNow !== exchangeLoaded) {
      board.upgrades = owned as PlayerUpgradeId[];
      board.exchangeCommodity = exchangeNow || null;
    }
    if (railyardCity !== loaded.railyardCity) board.railyardCity = railyardCity || null;
    if (saved && activeCities.join() !== saved.activeCities.join()) board.activeCities = activeCities;
    if (saved?.track && track && track.join() !== saved.track.join()) board.track = track;
    if (skipSale && shortfall !== null) board.skipSale = true;
    if (Object.keys(board).length > 0) moves.setPlayerBoard(boardPlayer, board);
    onClose();
  };

  const engineSelect = (id: string, value: string, onChange: (v: string) => void) => (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="editPlaytestDialog__select">
      <option value="">No engine</option>
      {ENGINE_TYPES.map((engine) => (
        <option key={engine.id} value={engine.id}>
          {engine.name}
        </option>
      ))}
    </select>
  );

  const numberInput = (id: string, value: string, onChange: (v: string) => void) => (
    <input
      id={id}
      className="editPlaytestDialog__select"
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, ""))}
    />
  );

  const handleCreateContract = () => {
    if (!selectedCommodity || !selectedDestination) return;
    const type = selectedType.toLowerCase() as "private" | "market";
    moves.addContract(selectedCommodity, selectedDestination, type);
    onClose();
  };

  return (
    <Sheet title="Edit Playtest" onClose={onClose}>
      <div className="editPlaytestDialog__form">
        <div className="editPlaytestDialog__row">
          <label htmlFor={`${id}-boardPlayer`} className="editPlaytestDialog__label">
            <b>Player board:</b>
          </label>
          <select
            id={`${id}-boardPlayer`}
            value={boardPlayer}
            onChange={(e) => selectBoardPlayer(e.target.value)}
            className="editPlaytestDialog__select"
          >
            <option value="">-- Select a player --</option>
            {G.players.map(([id, p]) => (
              <option key={id} value={id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        {boardPlayer && (
          <>
            <div className="editPlaytestDialog__row">
              <label htmlFor={`${id}-boardCash`} className="editPlaytestDialog__label">
                <b>Cash ($K):</b>
              </label>
              {numberInput(`${id}-boardCash`, cashK, setCashK)}
            </div>
            <div className="editPlaytestDialog__row">
              <label htmlFor={`${id}-boardDebt`} className="editPlaytestDialog__label">
                <b>Debt ($K, in 5s):</b>
              </label>
              {numberInput(`${id}-boardDebt`, debtK, setDebtK)}
            </div>
            <div className="editPlaytestDialog__row">
              <label htmlFor={`${id}-boardLight`} className="editPlaytestDialog__label">
                <EngineSlotIcon playerID={boardPlayer} avatarColor={G.players.find(([pid]) => pid === boardPlayer)?.[1].avatarColor} slot={0} />
                <b>engine:</b>
              </label>
              {engineSelect(`${id}-boardLight`, light, setLight)}
            </div>
            <div className="editPlaytestDialog__row">
              <label htmlFor={`${id}-boardDark`} className="editPlaytestDialog__label">
                <EngineSlotIcon playerID={boardPlayer} avatarColor={G.players.find(([pid]) => pid === boardPlayer)?.[1].avatarColor} slot={1} />
                <b>engine:</b>
              </label>
              {engineSelect(`${id}-boardDark`, dark, setDark)}
            </div>
            <div className="editPlaytestDialog__row">
              <span className="editPlaytestDialog__label" id={`${id}-upgrades`}>
                <b>Upgrades:</b>
              </span>
              <div className="editPlaytestDialog__checks" role="group" aria-labelledby={`${id}-upgrades`}>
                {BOARD_UPGRADES.map((u) => (
                  <label key={u.id}>
                    <input
                      type="checkbox"
                      checked={owned.includes(u.id)}
                      onChange={(e) =>
                        setOwned(e.target.checked ? [...owned, u.id] : owned.filter((id: string) => id !== u.id))
                      }
                    />{" "}
                    {u.name}
                  </label>
                ))}
              </div>
            </div>
            {owned.includes("commodities-exchange") && (
              <div className="editPlaytestDialog__row">
                <label htmlFor={`${id}-boardExchange`} className="editPlaytestDialog__label">
                  <b>Exchange commodity:</b>
                </label>
                <select
                  id={`${id}-boardExchange`}
                  value={exchange}
                  onChange={(e) => setExchange(e.target.value)}
                  className="editPlaytestDialog__select"
                >
                  <option value="">-- Select a commodity --</option>
                  {monopolizableCommodities().map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {owned.includes("railyard") && (
              <div className="editPlaytestDialog__row">
                <label htmlFor={`${id}-boardRailyard`} className="editPlaytestDialog__label">
                  <b>Railyard city:</b>
                </label>
                <select
                  id={`${id}-boardRailyard`}
                  value={railyardCity}
                  onChange={(e) => setRailyardCity(e.target.value)}
                  className="editPlaytestDialog__select"
                >
                  <option value="">-- Select a city --</option>
                  {cityNames.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <EditList
              id={`${id}-cities`}
              label="Cities:"
              addLabel="Add city:"
              addPrompt="-- Select a city --"
              items={activeCities}
              options={cityNames.filter((city) => !activeCities.includes(city))}
              edits={cityEdits}
              onEdit={setCityEdits}
            />
            {track && (
              <EditList
                id={`${id}-track`}
                label="Track:"
                addLabel="Add track:"
                addPrompt="-- Select a segment --"
                items={track}
                options={[...routes.keys()].filter((key) => !track.includes(key) && !railroadTrack.has(key))}
                nameOf={segmentName}
                edits={trackEdits}
                onEdit={setTrackEdits}
              />
            )}
            {shortfall !== null && (
              <div className="editPlaytestDialog__row">
                <span className="editPlaytestDialog__label" id={`${id}-bankruptcy`}>
                  <b>Bankruptcy:</b>
                </span>
                <div className="editPlaytestDialog__checks" role="group" aria-labelledby={`${id}-bankruptcy`}>
                  <label>
                    <input type="checkbox" checked={skipSale} onChange={(e) => setSkipSale(e.target.checked)} /> Skip selling
                    track and add {formatMoney(shortfallLoan(shortfall, 0))} to their debt
                  </label>
                </div>
              </div>
            )}
            <p className="editPlaytestDialog__note">
              {track && "Cities and track are corrected separately, and neither changes cash. "}
              The Hub and Regional Office are bought from Actions. Cargo is set on the Contracts tab.
            </p>
            <div className="modal__actions editPlaytestDialog__actions">
              <button type="button" className="button" onClick={handleSaveBoard}>
                Save Player Board
              </button>
            </div>
          </>
        )}
      </div>

      <div className="editPlaytestDialog__form editPlaytestDialog__form--separated">
        <div className="editPlaytestDialog__row">
          <label htmlFor={`${id}-commodity`} className="editPlaytestDialog__label">
            <b>Commodity:</b>
          </label>
          <select
            id={`${id}-commodity`}
            value={selectedCommodity}
            onChange={(e) => setSelectedCommodity(e.target.value)}
            className="editPlaytestDialog__select"
          >
            <option value="">-- Select a commodity --</option>
            {commodityNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="editPlaytestDialog__row">
          <label htmlFor={`${id}-destination`} className="editPlaytestDialog__label">
            <b>Destination:</b>
          </label>
          <select
            id={`${id}-destination`}
            value={selectedDestination}
            onChange={(e) => setSelectedDestination(e.target.value)}
            className="editPlaytestDialog__select"
          >
            <option value="">-- Select a city --</option>
            {cityNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="editPlaytestDialog__row">
          <label htmlFor={`${id}-type`} className="editPlaytestDialog__label">
            <b>Type:</b>
          </label>
          <select
            id={`${id}-type`}
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="editPlaytestDialog__select"
          >
            <option value="Private">Private</option>
            <option value="Market">Market</option>
          </select>
        </div>

        <div className="modal__actions editPlaytestDialog__actions">
          <button
            type="button"
            className="button"
            onClick={handleCreateContract}
            disabled={!selectedCommodity || !selectedDestination}
          >
            Create Manual Contract
          </button>
        </div>
      </div>
    </Sheet>
  );
}
