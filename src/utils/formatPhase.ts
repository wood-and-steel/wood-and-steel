import { displayRound } from './rounds';

/** "waiting_for_players" -> "Waiting for players" */
export function formatPhase(phase: string | undefined): string {
  if (!phase) return '—';
  const text = phase.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The lobby's status for a game: "Setting up" until play starts, then "Round 4", then "Game over". */
export function formatGameStatus(phase: string | undefined, round: number | undefined): string {
  switch (phase) {
    case 'waiting_for_players':
    case 'setup':
      return 'Setting up';
    case 'play':
    case 'bankruptcy':
      return round !== undefined ? `Round ${displayRound(round)}` : 'Playing';
    case 'game-end':
      return 'Game over';
    default:
      return formatPhase(phase);
  }
}
