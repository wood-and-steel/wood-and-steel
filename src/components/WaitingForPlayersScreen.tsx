import React from "react";
import { QRCodeSVG } from "qrcode.react";
import { useStorage } from "../providers/StorageProvider";
import { orderedSeatKeys, seatColors, type GameMetadata } from "../utils/gameManager";
import {
  PLAYER_AVATAR_COLORS,
  getAvatarTextColor,
  getPlayerInitials,
  playerColorName,
} from "../utils/playerAvatar";
import { shuffleArray } from "../utils/random";
import { PlayerAvatar } from "./PlayerAvatar";
import { PopupMenu, PopupMenuItem, PopupMenuSeparator } from "./PopupMenu";

/** Shuffle's effect: the list fades out, then the rows fade back in top to bottom. */
const SHUFFLE_FADE_MS = 200;
const SHUFFLE_ROW_STAGGER_MS = 100;

type ShuffleFx = { phase: "out" | "in"; heldOrder: string[] };

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

const BYOD_PLAYER_NAME_KEY = "byod_player_name";

function isDefaultSeatName(name: string | null | undefined): boolean {
  if (name == null || name === "") return true;
  if (name === "Host" || name === "Guest") return true;
  return /^Guest \d+$/.test(name);
}

export interface PlayerSeatDisplay {
  playerName?: string | null;
  /** The seat's player color; missing on seats from before colors were chosen (see seatColors). */
  color?: string;
  /** Present on bot seats (playtest-only, docs/BOT_PLAN.md). */
  bot?: { name: string; strategy: string } | null;
}

/** Props of the host's bot controls, a playtest-only component that App.tsx lazy-loads from src/bots/. */
export interface BotSeatControlsProps {
  gameCode: string;
  seats: Record<string, PlayerSeatDisplay>;
  openSeats: number;
  onSeatsChanged: () => void | Promise<void>;
}

export interface WaitingForPlayersScreenProps {
  gameCode: string;
  numPlayers: number;
  onStartGame?: (assignments: Record<string, string>) => void;
  onCancel?: () => void;
  onReturnToLobby?: () => void;
  /** Called when the host removes this device's seat. */
  onRemoved?: () => void;
  /** Shown to the host only; omitted in production builds. */
  botSeatControls?: React.ComponentType<BotSeatControlsProps> | null;
}

/** `order` with `key` moved to index `to`. */
function moveKey(order: string[], key: string, to: number): string[] {
  const rest = order.filter((k) => k !== key);
  rest.splice(Math.max(0, Math.min(to, rest.length)), 0, key);
  return rest;
}

function sameOrder(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((k, i) => k === b[i]);
}

function seatName(seatKey: string, seat: PlayerSeatDisplay | undefined): string {
  return seat?.playerName || `Player ${seatKey.substring(0, 8)}`;
}

/** The name a seat's initials come from: a bot's plain name, without its 🤖. */
function initialsName(seatKey: string, seat: PlayerSeatDisplay | undefined): string {
  return seat?.bot?.name || seatName(seatKey, seat);
}

/** A player color to choose. Its colors are set from a ref (no inline styles; see docs/CSS_ARCHITECTURE.md). */
function ColorSwatch({
  color,
  mine,
  ownerName,
  ownerInitialsName,
  disabled,
  onChoose,
}: {
  color: string;
  mine: boolean;
  ownerName: string | null;
  /** The owner's name for initials (a bot's without its 🤖). */
  ownerInitialsName: string | null;
  disabled: boolean;
  onChoose: (color: string) => void;
}): React.ReactElement {
  const ref = React.useRef<HTMLButtonElement>(null);
  React.useLayoutEffect(() => {
    ref.current?.style.setProperty("--swatch-color", color);
    ref.current?.style.setProperty("--swatch-text", getAvatarTextColor(color));
  }, [color]);

  const name = playerColorName(color);
  const label = mine ? `${name}, your color` : ownerName ? `${name}, ${ownerName}'s color` : `${name}, free`;
  const caption = mine ? "You" : ownerName ?? name;

  return (
    <div className="waitingScreen__swatchCell">
      <button
        ref={ref}
        type="button"
        className={`plainButton waitingScreen__swatch${mine ? " waitingScreen__swatch--mine" : ""}${
          ownerName ? " waitingScreen__swatch--taken" : ""
        }`}
        aria-label={label}
        aria-pressed={mine}
        disabled={disabled}
        onClick={() => onChoose(color)}
      >
        {mine ? (
          <svg className="waitingScreen__swatchCheck" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12.5 10 17.5 19 7" />
          </svg>
        ) : (
          ownerName && <span aria-hidden="true">{getPlayerInitials(ownerInitialsName ?? ownerName)}</span>
        )}
      </button>
      <span className="waitingScreen__swatchCaption" aria-hidden="true">
        {caption}
      </span>
    </div>
  );
}

/**
 * Displayed when a BYOD game is in the 'waiting_for_players' phase.
 * Shows the game code and the players in seat order, which is the play order. Each player sets
 * their name and color. The host reorders, shuffles and removes seats, and starts the game.
 */
export function WaitingForPlayersScreen({
  gameCode,
  numPlayers,
  onStartGame,
  onCancel,
  onReturnToLobby,
  onRemoved,
  botSeatControls: BotSeatControls,
}: WaitingForPlayersScreenProps): React.ReactElement {
  const storage = useStorage();
  const deviceId = storage.getDeviceId();
  const [metadata, setMetadata] = React.useState<Partial<GameMetadata> | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isStarting, setIsStarting] = React.useState(false);
  /** Why the latest load failed; the next successful load clears it. */
  const [loadError, setLoadError] = React.useState<string | null>(null);
  /** Why the latest action failed; stays until the next action, so polling doesn't hide it. */
  const [actionError, setActionError] = React.useState<string | null>(null);
  const error = actionError ?? loadError;
  const [notice, setNotice] = React.useState<string | null>(null);

  const [draftName, setDraftName] = React.useState("");
  const [isSavingName, setIsSavingName] = React.useState(false);
  const [nameStatus, setNameStatus] = React.useState("");

  const [isChoosingColor, setIsChoosingColor] = React.useState(false);
  const [colorStatus, setColorStatus] = React.useState("");

  /** The order being written, shown until the write lands so a poll doesn't show the old one. */
  const [pendingOrder, setPendingOrder] = React.useState<string[] | null>(null);
  const orderWriteRef = React.useRef(0);
  /** Order writes run one at a time, in order, so an older one can't land after a newer one. */
  const orderQueueRef = React.useRef<Promise<void>>(Promise.resolve());
  const [drag, setDrag] = React.useState<{ key: string; to: number } | null>(null);
  const listRef = React.useRef<HTMLOListElement>(null);
  /**
   * Shuffle's fade, for show only (Start Game waits on pendingOrder, not on this). While the list
   * fades out it keeps showing the order from before the shuffle; the rows fade in with the new one.
   */
  const [shuffleFx, setShuffleFx] = React.useState<ShuffleFx | null>(null);
  const shuffleTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [menuFor, setMenuFor] = React.useState<string | null>(null);
  const menuAnchorRef = React.useRef<HTMLButtonElement | null>(null);

  const isFirstRefresh = React.useRef(true);
  const hadSeatRef = React.useRef(false);
  const appliedSavedNameRef = React.useRef(false);
  /** Each load's number; a load that answers after a newer one started is dropped. */
  const refreshSeqRef = React.useRef(0);

  const playerSeats = (metadata?.playerSeats ?? {}) as Record<string, PlayerSeatDisplay>;
  const mySeat = playerSeats[deviceId] ?? null;
  const isHost = !!metadata && metadata.hostDeviceId === deviceId;
  const seatKeys: string[] = React.useMemo(() => orderedSeatKeys(metadata), [metadata]);
  const colors: Record<string, string> = React.useMemo(() => seatColors(metadata), [metadata]);

  const refreshData = React.useCallback(async () => {
    if (!gameCode) return;

    const seq = ++refreshSeqRef.current;
    try {
      const latest = (await storage.getMetadata(gameCode)) as Partial<GameMetadata> | null;
      if (seq !== refreshSeqRef.current) return;
      if (!latest) {
        setLoadError("Failed to load game data");
        return;
      }
      setMetadata(latest);

      const seat = latest.playerSeats?.[deviceId] ?? null;
      if (seat) {
        hadSeatRef.current = true;
      } else if (hadSeatRef.current || isFirstRefresh.current) {
        // Removed by the host, now or before this device (re)loaded the screen
        hadSeatRef.current = false;
        isFirstRefresh.current = false;
        onRemoved?.();
        return;
      }

      if (isFirstRefresh.current && seat) {
        const currentName = String(seat.playerName ?? "");
        const savedName =
          typeof localStorage !== "undefined"
            ? (localStorage.getItem(BYOD_PLAYER_NAME_KEY) ?? "").trim()
            : "";
        setDraftName(savedName && isDefaultSeatName(seat.playerName) ? savedName : currentName);
        isFirstRefresh.current = false;
      }

      setLoadError(null);
    } catch (e) {
      console.error("[WaitingForPlayersScreen] Error loading data:", e);
      if (seq === refreshSeqRef.current) setLoadError("Failed to load game data");
    } finally {
      setIsLoading(false);
    }
  }, [gameCode, storage, deviceId, onRemoved]);

  React.useEffect(() => {
    refreshData();
  }, [refreshData]);

  React.useEffect(() => {
    const interval = setInterval(() => {
      refreshData();
    }, 2000);

    return () => clearInterval(interval);
  }, [refreshData]);

  // Auto-apply saved name once when seat has default name (Host/Guest)
  React.useEffect(() => {
    if (
      !gameCode ||
      !mySeat ||
      appliedSavedNameRef.current ||
      !isDefaultSeatName(mySeat.playerName)
    ) {
      return;
    }
    const savedName =
      typeof localStorage !== "undefined"
        ? (localStorage.getItem(BYOD_PLAYER_NAME_KEY) ?? "").trim()
        : "";
    if (!savedName) return;

    appliedSavedNameRef.current = true;
    storage
      .updateMyPlayerName(gameCode, savedName)
      .then((result) => {
        if (result.success) {
          return refreshData();
        }
      })
      .catch((e) => {
        console.error("[WaitingForPlayersScreen] Error auto-applying saved name:", e);
        appliedSavedNameRef.current = false;
      });
  }, [gameCode, mySeat, storage, refreshData]);

  // Name: changes apply only with Save (or Enter); Cancel (or Escape) puts the saved name back.
  const savedName = String(mySeat?.playerName ?? "");
  const trimmedDraft = draftName.trim();
  const nameUnchanged = trimmedDraft === savedName || trimmedDraft === "";

  const handleNameSave = async () => {
    if (!gameCode || !mySeat || nameUnchanged || isSavingName) return;

    setIsSavingName(true);
    setNameStatus("");
    setActionError(null);
    try {
      const result = await storage.updateMyPlayerName(gameCode, trimmedDraft);
      if (!result.success) {
        console.error("[WaitingForPlayersScreen] Failed to save name:", result.error);
        setActionError("Failed to save name");
      } else {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(BYOD_PLAYER_NAME_KEY, trimmedDraft);
        }
        setDraftName(trimmedDraft);
        setNameStatus("Saved");
        await refreshData();
      }
    } catch (e) {
      console.error("[WaitingForPlayersScreen] Error saving name:", e);
      setActionError("Failed to save name");
    } finally {
      setIsSavingName(false);
    }
  };

  const handleNameCancel = () => {
    setDraftName(savedName);
    setNameStatus("");
  };

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleNameSave();
    } else if (e.key === "Escape") {
      e.preventDefault();
      handleNameCancel();
    }
  };

  // Color: a taken color's owner moves to the first free color, or swaps when none is free.
  const handleChooseColor = async (color: string) => {
    if (!gameCode || !mySeat || isChoosingColor || colors[deviceId] === color) return;

    setIsChoosingColor(true);
    setColorStatus("");
    setActionError(null);
    try {
      const result = await storage.chooseMyColor(gameCode, color);
      if (!result.success) {
        console.error("[WaitingForPlayersScreen] Failed to choose color:", result.error);
        setActionError("Failed to change color");
      } else if (result.displaced) {
        const other = seatName(result.displaced.seatKey, playerSeats[result.displaced.seatKey]);
        const theirs = playerColorName(result.displaced.color);
        setColorStatus(
          result.displaced.swapped
            ? `You swapped colors with ${other}. They are ${theirs} now.`
            : `You took ${playerColorName(color)}. ${other} is ${theirs} now.`
        );
      }
      await refreshData();
    } catch (e) {
      console.error("[WaitingForPlayersScreen] Error choosing color:", e);
      setActionError("Failed to change color");
    } finally {
      setIsChoosingColor(false);
    }
  };

  // Seat order (host): drag by the grip, the row menus, or Shuffle.
  const baseOrder: string[] = pendingOrder ?? seatKeys;
  const shownOrder: string[] = drag ? moveKey(baseOrder, drag.key, drag.to) : baseOrder;

  const commitOrder = (order: string[]) => {
    if (isStarting || sameOrder(order, baseOrder)) return;
    const write = ++orderWriteRef.current;
    setPendingOrder(order);
    setActionError(null);
    orderQueueRef.current = orderQueueRef.current.then(async () => {
      try {
        const result = await storage.setSeatOrder(gameCode, order);
        if (!result.success) {
          console.error("[WaitingForPlayersScreen] Failed to reorder players:", result.error);
          setActionError("Failed to reorder players");
        }
      } catch (e) {
        console.error("[WaitingForPlayersScreen] Error reordering players:", e);
        setActionError("Failed to reorder players");
      }
      // Only the last queued write refreshes and shows the stored order
      if (orderWriteRef.current === write) {
        await refreshData();
        if (orderWriteRef.current === write) setPendingOrder(null);
      }
    });
  };

  const playShuffleFx = () => {
    if (prefersReducedMotion()) return;
    // A shuffle mid-fade-out keeps fading out; one mid-fade-in starts over from the list as shown
    if (shuffleFx?.phase === "out") return;
    if (shuffleTimerRef.current) clearTimeout(shuffleTimerRef.current);
    setShuffleFx({ phase: "out", heldOrder: shownOrder });
    const rowCount = Math.max(numPlayers, seatKeys.length);
    shuffleTimerRef.current = setTimeout(() => {
      setShuffleFx((fx: ShuffleFx | null) => fx && { ...fx, phase: "in" });
      shuffleTimerRef.current = setTimeout(() => {
        shuffleTimerRef.current = null;
        setShuffleFx(null);
      }, SHUFFLE_FADE_MS + SHUFFLE_ROW_STAGGER_MS * (rowCount - 1));
    }, SHUFFLE_FADE_MS);
  };

  React.useEffect(
    () => () => {
      if (shuffleTimerRef.current) clearTimeout(shuffleTimerRef.current);
    },
    []
  );

  React.useEffect(() => {
    listRef.current?.style.setProperty("--shuffle-fade", `${SHUFFLE_FADE_MS}ms`);
    listRef.current?.style.setProperty("--shuffle-stagger", `${SHUFFLE_ROW_STAGGER_MS}ms`);
  }, []);

  const handleShuffle = () => {
    setNotice(null);
    playShuffleFx();
    commitOrder(shuffleArray(baseOrder.slice()) as string[]);
  };

  const listedOrder: string[] = shuffleFx?.phase === "out" ? shuffleFx.heldOrder : shownOrder;

  /** Sets a row's place in the list, which staggers Shuffle's fade-in. */
  const rowIndexRef = (index: number) => (el: HTMLLIElement | null) => {
    el?.style.setProperty("--row-index", String(index));
  };

  const handleGripPointerDown = (e: React.PointerEvent<HTMLSpanElement>, key: string) => {
    if (e.button !== 0 || isStarting) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setMenuFor(null);
    setDrag({ key, to: baseOrder.indexOf(key) });
  };

  const handleGripPointerMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (!drag || !listRef.current) return;
    const seatRows = listRef.current.querySelectorAll<HTMLElement>("[data-seat-key]");
    const rows = Array.from(seatRows as ArrayLike<HTMLElement>).filter(
      (row) => row.dataset.seatKey !== drag.key
    );
    const to = rows.filter((row) => {
      const rect = row.getBoundingClientRect();
      return e.clientY > rect.top + rect.height / 2;
    }).length;
    if (to !== drag.to) setDrag({ ...drag, to });
  };

  const handleGripPointerUp = () => {
    if (!drag) return;
    const order = moveKey(baseOrder, drag.key, drag.to);
    setDrag(null);
    commitOrder(order);
  };

  const handleGripPointerCancel = () => setDrag(null);

  const closeMenu = React.useCallback(() => setMenuFor(null), []);

  const toggleMenu = (e: React.MouseEvent<HTMLButtonElement>, key: string) => {
    menuAnchorRef.current = e.currentTarget;
    setMenuFor((open: string | null) => (open === key ? null : key));
  };

  const menuIndex = menuFor ? baseOrder.indexOf(menuFor) : -1;
  const menuSeat = menuFor ? playerSeats[menuFor] : undefined;

  const handleMove = (delta: number) => {
    if (!menuFor) return;
    const order = moveKey(baseOrder, menuFor, menuIndex + delta);
    setMenuFor(null);
    commitOrder(order);
  };

  const handleRemove = async () => {
    if (!menuFor || menuFor === deviceId) return;
    const key = menuFor;
    const name = seatName(key, playerSeats[key]);
    setMenuFor(null);
    setActionError(null);
    try {
      const result = await storage.removePlayerSeat(gameCode, key);
      if (!result.success) {
        console.error("[WaitingForPlayersScreen] Failed to remove player:", result.error);
        setActionError(`Failed to remove ${name}`);
      } else {
        setNotice(`${name} was removed. Their seat is open again.`);
      }
      await refreshData();
    } catch (e) {
      console.error("[WaitingForPlayersScreen] Error removing player:", e);
      setActionError(`Failed to remove ${name}`);
    }
  };

  const handleStartGame = async () => {
    if (!isHost || !allPlayersJoined || pendingOrder || isSavingName || isChoosingColor) return;

    setIsStarting(true);
    setMenuFor(null);
    setActionError(null);
    try {
      const result = await storage.startBYODGame(gameCode);

      if (!result.success) {
        console.error("[WaitingForPlayersScreen] Failed to start game:", result.error);
        setActionError(`Failed to start game: ${result.error}`);
        setIsStarting(false);
        return;
      }

      if (onStartGame && result.assignments) {
        onStartGame(result.assignments);
      }
    } catch (e) {
      console.error("[WaitingForPlayersScreen] Error starting game:", e);
      setActionError("Failed to start game");
      setIsStarting(false);
    }
  };

  const handleCancel = () => {
    if (!isHost) return;

    onCancel?.();
  };

  const handleReturnToLobby = () => {
    onReturnToLobby?.();
  };

  /** The game's join link: what the QR code encodes and what Share sends. */
  const joinUrl = typeof window !== "undefined" ? `${window.location.origin}/g/${gameCode}` : "";

  /** Opens the device's share sheet; where there is none (most desktop browsers), copies the link. */
  const handleShare = async () => {
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: "Wood and Steel", url: joinUrl });
      } else {
        await navigator.clipboard.writeText(joinUrl);
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // the player closed the sheet
      console.error("[WaitingForPlayersScreen] Failed to share link:", e);
    }
  };

  const joinedCount = seatKeys.length;
  const allPlayersJoined = joinedCount >= numPlayers;
  const openSeats = Math.max(0, numPlayers - joinedCount);

  if (isLoading && !metadata) {
    return (
      <div className="waitingScreen">
        <div className="waitingScreen__content">
          <p>Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="waitingScreen">
      <div className="waitingScreen__content">
        <h1 className="waitingScreen__title">Waiting for Players</h1>

        <div className="waitingScreen__codeSection">
          {typeof window !== "undefined" && (
            <div className="waitingScreen__qrWrapper">
              <QRCodeSVG
                value={joinUrl}
                size={160}
                level="M"
              />
            </div>
          )}
          <p className="waitingScreen__codeLabel">Share this code with other players:</p>
          <div className="waitingScreen__codeDisplay">
            <span className="waitingScreen__code">{gameCode}</span>
            <button
              type="button"
              className="button waitingScreen__shareButton"
              onClick={handleShare}
              title="Share the join link"
            >
              <svg className="waitingScreen__shareIcon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 15V3M8 7l4-4 4 4M8 10H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-2" />
              </svg>
              Share
            </button>
          </div>
        </div>

        {error && <div className="waitingScreen__error">{error}</div>}

        {mySeat && (
          <div className="waitingScreen__nameSection">
            <div>
              <label className="waitingScreen__nameLabel" htmlFor="playerName">
                Your name
              </label>
              <div className="waitingScreen__nameRow">
                <input
                  id="playerName"
                  type="text"
                  className="waitingScreen__nameInput"
                  value={draftName}
                  onChange={(e) => {
                    setDraftName(e.target.value);
                    setNameStatus("");
                  }}
                  onKeyDown={handleNameKeyDown}
                  placeholder="Enter your name"
                  maxLength={20}
                  disabled={isSavingName}
                />
                <div className="waitingScreen__nameActions">
                  <button
                    type="button"
                    className="button waitingScreen__saveButton"
                    onClick={handleNameSave}
                    disabled={nameUnchanged || isSavingName}
                  >
                    {isSavingName ? "Saving..." : "Save"}
                  </button>
                  <button
                    type="button"
                    className="button"
                    onClick={handleNameCancel}
                    disabled={draftName === savedName || isSavingName}
                  >
                    Cancel
                  </button>
                </div>
              </div>
              <span className="waitingScreen__savingIndicator" role="status">
                {nameStatus}
              </span>
            </div>

            <fieldset className="waitingScreen__colorSection">
              <legend className="waitingScreen__nameLabel">Your color</legend>
              <div className="waitingScreen__swatches">
                {PLAYER_AVATAR_COLORS.map((color) => {
                  const ownerKey = seatKeys.find((key) => key !== deviceId && colors[key] === color);
                  return (
                    <ColorSwatch
                      key={color}
                      color={color}
                      mine={colors[deviceId] === color}
                      ownerName={ownerKey ? seatName(ownerKey, playerSeats[ownerKey]) : null}
                      ownerInitialsName={ownerKey ? initialsName(ownerKey, playerSeats[ownerKey]) : null}
                      disabled={isChoosingColor}
                      onChoose={handleChooseColor}
                    />
                  );
                })}
              </div>
              <p className="waitingScreen__colorStatus" role="status">
                {colorStatus}
              </p>
            </fieldset>
          </div>
        )}

        <div className="waitingScreen__playersSection">
          <div className="waitingScreen__playersHeader">
            <h2 id="waitingScreenPlayersTitle" className="waitingScreen__playersTitle">
              Players ({joinedCount}/{numPlayers})
            </h2>
            {isHost && (
              <button
                type="button"
                className="button waitingScreen__shuffleButton"
                onClick={handleShuffle}
                disabled={joinedCount < 2 || isStarting}
              >
                <svg className="waitingScreen__shuffleIcon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
                </svg>
                Shuffle
              </button>
            )}
          </div>
          {isHost && (
            <p className="waitingScreen__playersHint">
              Top to bottom is the play order. Drag or use the menus to reorder them.
            </p>
          )}
          <ol
            className={`waitingScreen__playersList${
              shuffleFx ? ` waitingScreen__playersList--shuffle${shuffleFx.phase === "out" ? "Out" : "In"}` : ""
            }`}
            ref={listRef}
            aria-labelledby="waitingScreenPlayersTitle"
          >
            {listedOrder.map((seatKey, index) => {
              const seat = playerSeats[seatKey];
              if (!seat) return null;
              const isMe = seatKey === deviceId;
              const name = seatName(seatKey, seat);
              const tag = isMe ? "(You)" : seatKey === metadata?.hostDeviceId ? "(Host)" : null;
              return (
                <li
                  key={seatKey}
                  ref={rowIndexRef(index)}
                  data-seat-key={seatKey}
                  className={`waitingScreen__playerItem${isMe ? " waitingScreen__playerItem--me" : ""}${
                    drag?.key === seatKey ? " waitingScreen__playerItem--dragging" : ""
                  }`}
                >
                  {isHost && (
                    <span
                      className="waitingScreen__grip"
                      aria-hidden="true"
                      onPointerDown={(e) => handleGripPointerDown(e, seatKey)}
                      onPointerMove={handleGripPointerMove}
                      onPointerUp={handleGripPointerUp}
                      onPointerCancel={handleGripPointerCancel}
                    >
                      <svg viewBox="0 0 24 24">
                        <circle cx="9" cy="6" r="1.6" />
                        <circle cx="15" cy="6" r="1.6" />
                        <circle cx="9" cy="12" r="1.6" />
                        <circle cx="15" cy="12" r="1.6" />
                        <circle cx="9" cy="18" r="1.6" />
                        <circle cx="15" cy="18" r="1.6" />
                      </svg>
                    </span>
                  )}
                  <span className="waitingScreen__playerPosition">{index + 1}</span>
                  <PlayerAvatar name={initialsName(seatKey, seat)} avatarColor={colors[seatKey]} />
                  <span className="waitingScreen__playerName">
                    {name}
                    {tag && <span className="waitingScreen__playerTag"> {tag}</span>}
                  </span>
                  {isHost && (
                    <button
                      type="button"
                      className="plainButton waitingScreen__menuButton"
                      aria-label={`Options for ${name}`}
                      aria-haspopup="menu"
                      aria-expanded={menuFor === seatKey}
                      disabled={isStarting}
                      onClick={(e) => toggleMenu(e, seatKey)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="5" cy="12" r="1.8" />
                        <circle cx="12" cy="12" r="1.8" />
                        <circle cx="19" cy="12" r="1.8" />
                      </svg>
                    </button>
                  )}
                </li>
              );
            })}
            {Array.from({ length: openSeats }, (_, i) => (
              <li
                key={`open-${i}`}
                ref={rowIndexRef(joinedCount + i)}
                className="waitingScreen__playerItem waitingScreen__playerItem--open"
              >
                {isHost && <span className="waitingScreen__grip" aria-hidden="true" />}
                <span className="waitingScreen__playerPosition">{joinedCount + i + 1}</span>
                <span className="waitingScreen__playerName waitingScreen__playerName--open">
                  Open seat
                </span>
              </li>
            ))}
          </ol>
          {notice && (
            <p className="waitingScreen__notice" role="status">
              {notice}
            </p>
          )}
        </div>

        <PopupMenu
          isOpen={isHost && menuFor != null && !!menuSeat}
          onClose={closeMenu}
          anchorRef={menuAnchorRef}
          placement={{ side: "bottom", align: "end" }}
        >
          <PopupMenuItem disabled={menuIndex <= 0} onClick={() => handleMove(-1)}>
            Move up
          </PopupMenuItem>
          <PopupMenuItem
            disabled={menuIndex < 0 || menuIndex >= baseOrder.length - 1}
            onClick={() => handleMove(1)}
          >
            Move down
          </PopupMenuItem>
          <PopupMenuSeparator />
          <PopupMenuItem
            className="plainButton popupMenu__item waitingScreen__removeItem"
            disabled={menuFor === deviceId}
            onClick={handleRemove}
          >
            {menuSeat?.bot ? "Remove bot" : "Remove from game"}
          </PopupMenuItem>
        </PopupMenu>

        <div className="waitingScreen__actions">
          {isHost ? (
            <>
              <button
                className="button waitingScreen__startButton"
                onClick={handleStartGame}
                disabled={
                  !allPlayersJoined || isStarting || pendingOrder != null || isSavingName || isChoosingColor
                }
              >
                {isStarting ? "Starting..." : "Start Game"}
              </button>
              <button
                className="button waitingScreen__cancelButton"
                onClick={handleCancel}
                disabled={isStarting}
              >
                Cancel Game
              </button>
            </>
          ) : (
            <button className="button" onClick={handleReturnToLobby}>
              Return to Lobby
            </button>
          )}
        </div>

        {isHost && BotSeatControls && (
          <React.Suspense fallback={null}>
            <BotSeatControls
              gameCode={gameCode}
              seats={playerSeats}
              openSeats={openSeats}
              onSeatsChanged={refreshData}
            />
          </React.Suspense>
        )}

        <div className="waitingScreen__statusMessage">
          {!allPlayersJoined ? (
            <p>
              Waiting for {openSeats} more player{openSeats > 1 ? "s" : ""} to join...
            </p>
          ) : isHost ? (
            <p>All players have joined! Click "Start Game" to begin.</p>
          ) : (
            <p>All players have joined! Waiting for host to start the game...</p>
          )}
        </div>
      </div>
    </div>
  );
}
