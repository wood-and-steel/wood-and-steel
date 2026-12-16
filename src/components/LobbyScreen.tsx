import React from "react";
import { useNavigate } from "react-router-dom";
import { useLobbyStore } from "../stores/lobbyStore";
import { useStorage } from "../providers/StorageProvider";
import { SUPABASE_DASHBOARD_URL } from "../config/storage";
import { CloudUnavailableError, isCloudUnreachableError } from "../utils/storage/cloudErrors";
import type { GameListItem } from "../utils/storage/storageAdapter";
import {
  getListedPlayerNames,
  isDeviceInGame,
  isSupportedGameMetadata,
} from "../utils/gameManager";
import { formatGameStatus } from "../utils/formatPhase";
import { usePageTitle } from "../hooks/usePageTitle";

const NOT_PLAYING_MESSAGE = "This device is not playing this game.";

const JOIN_ERROR_MESSAGES: Record<string, string> = {
  INVALID_CODE: "Invalid game code format. Please check and try again.",
  GAME_NOT_FOUND: "Game not found. Please check the code and try again.",
  WRONG_GAME_MODE: "This game was created by an older version and can no longer be joined.",
  GAME_FULL: "This game is full. No more players can join.",
  ALREADY_JOINED: "You have already joined this game.",
  GAME_STARTED: NOT_PLAYING_MESSAGE,
  UPDATE_FAILED: "Unable to join game. Please try again.",
  NOT_JOINED: NOT_PLAYING_MESSAGE,
};

function isCloudUnavailable(error: unknown): boolean {
  return error instanceof CloudUnavailableError || isCloudUnreachableError(error);
}

export interface LobbyScreenGameManager {
  onListGames: () => Promise<GameListItem[] | unknown[]>;
  onDeleteGame: (code: string) => Promise<boolean>;
}

export interface LobbyScreenProps {
  gameManager: LobbyScreenGameManager;
  onEnterGame?: (gameCode: string) => Promise<void>;
  onNewGame?: (numPlayers: number) => void;
}

/**
 * Full-screen lobby that serves as the entry point for the application.
 * Allows players to manage their games (view, enter, delete, create new).
 */
export function LobbyScreen({
  gameManager,
  onEnterGame,
  onNewGame,
}: LobbyScreenProps): React.ReactElement {
  const [games, setGames] = React.useState<GameListItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [showLoadingIndicator, setShowLoadingIndicator] = React.useState(false);
  const [cloudError, setCloudError] = React.useState<"unavailable" | "generic" | null>(null);
  const { selectedGameCode, joinFormPrefill, clearJoinFormPrefill, setJoinFormPrefill, lobbyNotice, setLobbyNotice } =
    useLobbyStore();
  const storage = useStorage();
  const deviceId = storage.getDeviceId();
  const navigate = useNavigate();
  usePageTitle("Lobby · Wood & Steel");

  const doJoinGame = React.useCallback(
    async (code: string): Promise<void> => {
      setJoinError("");
      setIsJoining(true);
      try {
        const result = await storage.joinGame(code);
        if (!result.success) {
          const errorMessage =
            JOIN_ERROR_MESSAGES[result.error ?? ""] ?? "Unable to join game. Please try again.";
          setJoinFormPrefill(code, errorMessage);
          return;
        }
        if (onEnterGame) {
          await onEnterGame(code);
          navigate("/", { replace: true });
        }
      } catch (error) {
        console.error("[LobbyScreen] Error joining game:", error);
        if (isCloudUnavailable(error)) {
          setCloudError("unavailable");
          setJoinFormPrefill(code, "Can't reach the game server. Please try again.");
          return;
        }
        setJoinFormPrefill(code, "An unexpected error occurred. Please try again.");
      } finally {
        setIsJoining(false);
      }
    },
    [storage, onEnterGame, setJoinFormPrefill, navigate]
  );

  React.useEffect(() => {
    if (!joinFormPrefill?.code) return;

    if (joinFormPrefill.error) {
      setJoinGameCode(joinFormPrefill.code);
      setJoinError(joinFormPrefill.error);
      clearJoinFormPrefill();
      return;
    }

    if (joinFormPrefill.autoJoin) {
      const code = joinFormPrefill.code;
      clearJoinFormPrefill();
      doJoinGame(code);
    }
  }, [joinFormPrefill, clearJoinFormPrefill, setJoinFormPrefill, doJoinGame]);

  // The notice moves from the store into this screen, so it shows until this device leaves the
  // lobby. Not cleared in an unmount cleanup: StrictMode runs that cleanup on mount in development.
  const [notice, setNotice] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!lobbyNotice) return;
    setNotice(lobbyNotice);
    setLobbyNotice(null);
  }, [lobbyNotice, setLobbyNotice]);

  const [joinGameCode, setJoinGameCode] = React.useState("");
  const [joinError, setJoinError] = React.useState("");
  const [isJoining, setIsJoining] = React.useState(false);

  const refreshGames = React.useCallback(
    async (showLoading = false) => {
      const startTime = Date.now();

      try {
        setIsLoading(true);
        setCloudError(null);
        if (showLoading) {
          setShowLoadingIndicator(false);
          const loadingTimeout = setTimeout(() => {
            setShowLoadingIndicator(true);
          }, 250);

          const gamesList = await gameManager.onListGames();
          clearTimeout(loadingTimeout);

          if (Date.now() - startTime >= 250) {
            setShowLoadingIndicator(true);
            setTimeout(() => setShowLoadingIndicator(false), 100);
          }

          setGames((gamesList as GameListItem[]) || []);
        } else {
          const gamesList = await gameManager.onListGames();
          setGames((gamesList as GameListItem[]) || []);
        }
      } catch (error) {
        console.error("[LobbyScreen] Error loading games:", error);
        setGames([]);
        setCloudError(isCloudUnavailable(error) ? "unavailable" : "generic");
      } finally {
        setIsLoading(false);
      }
    },
    [gameManager]
  );

  React.useEffect(() => {
    refreshGames();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Rows created by older app versions can't be opened, so they aren't listed.
  const filteredGames = React.useMemo(
    () => games.filter((game: GameListItem) => isSupportedGameMetadata(game.metadata)),
    [games]
  );

  const handleRowClick = async (game: GameListItem) => {
    const gameCode = game.code;
    if (gameCode === selectedGameCode) return;

    const isWaiting = game.phase === "waiting_for_players";
    if (isWaiting) {
      setIsJoining(true);
      setJoinError("");
      try {
        const result = await storage.joinGame(gameCode);
        if (!result.success) {
          const errorMessage =
            JOIN_ERROR_MESSAGES[result.error ?? ""] ?? "Unable to join game. Please try again.";
          setJoinGameCode(gameCode);
          setJoinError(errorMessage);
          setIsJoining(false);
          return;
        }
      } catch (error) {
        console.error("[LobbyScreen] Error joining game:", error);
        setJoinGameCode(gameCode);
        setJoinError("An unexpected error occurred. Please try again.");
        setIsJoining(false);
        return;
      }
      setIsJoining(false);
    }

    if (onEnterGame) {
      await onEnterGame(gameCode);
    }
  };

  const handleDeleteGame = async (gameCode: string, event: React.MouseEvent) => {
    event.stopPropagation();

    if (window.confirm(`Are you sure you want to delete game "${gameCode}"?`)) {
      try {
        const deleted = await gameManager.onDeleteGame(gameCode);
        if (deleted) {
          await refreshGames();
        } else {
          alert(`Failed to delete game "${gameCode}".`);
        }
      } catch (error) {
        console.error("[LobbyScreen] Error deleting game:", error);
        alert(
          `Failed to delete game "${gameCode}". ${error instanceof Error ? error.message : "Please try again."}`
        );
      }
    }
  };

  const handleNewGame = (numPlayers: number) => {
    if (onNewGame) {
      onNewGame(numPlayers);
    }
  };

  const handleJoinGame = async (e: React.FormEvent) => {
    e.preventDefault();

    const code = joinGameCode.trim().toUpperCase();

    if (!code) {
      setJoinError("Please enter a game code.");
      return;
    }

    await doJoinGame(code);
    setJoinGameCode("");
  };

  const handleJoinCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setJoinGameCode(e.target.value);
    if (joinError) setJoinError("");
  };

  const formatLastModified = (isoString: string): string => {
    try {
      const date = new Date(isoString);
      // Month, day and time, without the year or seconds
      return date.toLocaleString(undefined, {
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
    } catch {
      return "Unknown";
    }
  };

  return (
    <main className="lobbyScreen">
      <div className="lobbyScreen__content">
        <h1 className="lobbyScreen__title">
          Wood and Steel
          {showLoadingIndicator && (
            <span className="lobbyScreen__loadingIndicator">
              <span className="lobbyScreen__spinner" aria-hidden="true" />
            </span>
          )}
        </h1>

        {notice && (
          <p className="lobbyScreen__notice" role="status">
            {notice}
          </p>
        )}

        {cloudError && (
          <div className="lobbyScreen__cloudError" role="alert">
            {cloudError === "unavailable" ? (
              <p>
                Cloud storage is unavailable. The Supabase project is likely paused (free-tier
                projects pause after inactivity).{" "}
                <a
                  className="lobbyScreen__cloudErrorLink"
                  href={SUPABASE_DASHBOARD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open the Supabase dashboard
                </a>{" "}
                to sign in and resume the project, then retry.
              </p>
            ) : (
              <p>Unable to load cloud games. Check your connection and try again.</p>
            )}
            <button
              type="button"
              className="button lobbyScreen__cloudErrorRetry"
              onClick={() => refreshGames(true)}
              disabled={isLoading}
            >
              Retry
            </button>
          </div>
        )}

        <div className="lobbyScreen__joinGame">
          <form onSubmit={handleJoinGame} className="lobbyScreen__joinForm">
            <label htmlFor="joinGameCode" className="lobbyScreen__joinLabel">
              Join a game:
            </label>
            <input
              id="joinGameCode"
              type="text"
              value={joinGameCode}
              onChange={handleJoinCodeChange}
              placeholder="Game code"
              className="lobbyScreen__joinInput"
              maxLength={6}
              disabled={isJoining || !!cloudError}
              autoComplete="off"
              autoCapitalize="characters"
              aria-invalid={joinError ? true : undefined}
              aria-describedby={joinError ? "joinGameError" : undefined}
            />
            <button
              type="submit"
              className="button lobbyScreen__joinButton"
              disabled={isJoining || !joinGameCode.trim() || !!cloudError}
            >
              {isJoining ? "Joining..." : "Join"}
            </button>
          </form>
          {joinError && (
            <p className="lobbyScreen__joinError" role="alert" id="joinGameError">
              {joinError}
            </p>
          )}
        </div>

        <div className="lobbyScreen__newGame">
          <span>Start a new game:</span>
          {[2, 3, 4, 5].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => handleNewGame(num)}
              className="button"
              aria-label={`New ${num}-player game`}
              disabled={!!cloudError}
            >
              {num}
            </button>
          ))}
          <span>players</span>
        </div>

        {isLoading ? (
          <div className="lobbyScreen__emptyState">
            <p role="status">Loading games...</p>
          </div>
        ) : cloudError ? (
          <div className="lobbyScreen__emptyState">
            <p>Cloud games cannot be listed until storage is available.</p>
          </div>
        ) : filteredGames.length === 0 ? (
          <div className="lobbyScreen__emptyState">
            <p>No games found.</p>
          </div>
        ) : (
          <>
            <table className="lobbyGames" aria-label="Games">
              {/* Column headers for screen readers; the columns speak for themselves on screen. */}
              <thead className="visuallyHidden">
                <tr>
                  <th scope="col">Game</th>
                  <th scope="col">Status</th>
                  <th scope="col">Players</th>
                  <th scope="col" className="lobbyGames__lastTurn">Last turn</th>
                  <th scope="col">Delete</th>
                </tr>
              </thead>
              <tbody>
                {filteredGames.map((game: GameListItem) => {
                  const isMine = isDeviceInGame(game.metadata, deviceId);
                  const isCurrent = game.code === selectedGameCode;
                  const playerNames = getListedPlayerNames(game).join(", ");
                  const rowClass = [
                    "lobbyGames__game",
                    isMine && "lobbyGames__game--mine",
                    isCurrent && "lobbyGames__game--current",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    // The whole row opens the game for a mouse or a tap; the code is a button for the keyboard.
                    <tr
                      key={game.code}
                      className={rowClass}
                      aria-current={isCurrent ? "true" : undefined}
                      onClick={() => handleRowClick(game)}
                    >
                      <td className="lobbyGames__cell lobbyGames__code">
                        <button
                          type="button"
                          className="plainButton lobbyGames__open"
                          aria-label={`Open game ${game.code}${isMine ? ", you play in it" : ""}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRowClick(game);
                          }}
                        >
                          {game.code}
                        </button>
                      </td>
                      <td className="lobbyGames__cell lobbyGames__phase">
                        {formatGameStatus(game.phase, game.round)}
                      </td>
                      <td className="lobbyGames__cell lobbyGames__players" title={playerNames}>
                        {playerNames}
                      </td>
                      <td className="lobbyGames__cell lobbyGames__lastTurn">
                        {formatLastModified(game.lastModified)}
                      </td>
                      <td className="lobbyGames__cell lobbyGames__delete">
                        <button
                          type="button"
                          className="plainButton lobbyGames__deleteButton"
                          onClick={(e) => handleDeleteGame(game.code, e)}
                          aria-label={`Delete game ${game.code}`}
                        >
                          <svg className="lobbyGames__deleteIcon" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </div>
    </main>
  );
}
