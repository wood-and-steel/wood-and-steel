/** "waiting_for_players" -> "Waiting for players" */
export function formatPhase(phase: string | undefined): string {
  if (!phase) return '—';
  const text = phase.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
