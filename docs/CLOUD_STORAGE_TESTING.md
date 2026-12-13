# Cloud Storage Testing Guide

This document describes how to test the cloud storage features: real-time sync and conflict resolution. All games are stored in Supabase.

## Prerequisites

1. **Supabase Setup**: Ensure you have a Supabase project configured with:
   - `VITE_SUPABASE_URL` environment variable
   - `VITE_SUPABASE_ANON_KEY` environment variable
   - Database schema created (see `CLOUD_STORAGE_MIGRATION_PLAN.md`)
   - The `games` trigger from `src/utils/storage/games.sql` applied (SQL editor; safe to re-run). It makes the server set `last_modified`, which saves and realtime ordering depend on.

## How saves work

- `last_modified` is the version of a game's **state**. The server sets it, and it moves forward only when the state changes. Metadata changes (seats, names) leave it alone.
- A device saves with the version its state is based on. The save is a conditional update: if another device saved first, nothing is written, the save returns false, and the device catches up with the stored state (`onSaveConflict` in `gameManager.ts`, applied by `App.tsx`).
- The exception is cargo, which a player can record for their own engines off turn, while the current player is moving. When one side of the race changed only cargo, the two are merged instead (`src/utils/stateMerge.ts`): the save queue merges and saves again (`onSaveMerged`, applied by `App.tsx`), saves queued behind it keep the merge, and a realtime update that only changes cargo is added to this device's moves still on their way, rather than replacing them. So neither the cargo nor the current player's move is lost. Any other change made off turn would bring back the race, so cargo stays the only one.
- One device's saves run one at a time, in order (`saveGameState` queues them), so back-to-back moves don't conflict with each other.
- Metadata updates (`updateGameMetadata`) write only if the metadata is unchanged since they read it, and retry otherwise, so two devices joining at once both get seats.
- New games are inserted, never upserted, so a new game can't replace an existing one with the same code.

## Testing Real-Time Sync

### Setup
1. Open the app in two different browser windows/tabs (or use incognito mode for the second)
2. Ensure both are connected to the same Supabase instance
3. Create or load a game in the first window

### Test Steps
1. **Window 1**: Create a new game or load an existing game
2. **Window 2**: Enter the same game code
3. **Window 1**: Make a move (e.g., generate a contract, end turn)
4. **Window 2**: Should automatically update within 1-2 seconds without refresh

### Expected Behavior
- Both windows should show the same game state
- Changes in one window should appear in the other window automatically
- Console should show: `[App] Received real-time update for game: <CODE>`
- No page refresh required

## Testing Conflict Resolution

### Setup
1. Open the app in two browser windows
2. Load the same game in both windows
3. Make simultaneous changes

### Test Steps
1. **Window 1**: Make a move (e.g., generate a contract)
2. **Window 2**: Quickly make a different move before Window 1's save completes
3. Observe which change "wins"

### Expected Behavior
- The first save to land wins; the other is not written
- The losing window's console shows `[SupabaseAdapter.saveGame] Conflict for game ... Not saved.` and `[saveGameState] Game "..." was saved by another device first`
- The losing window switches to the winning state (its own move is undone there)
- Both windows end on the same state

### Manual Conflict Test
```javascript
// In either window's console, on an existing game TESTG:
const { getStorageAdapter } = await import('./src/utils/storage/index');
const adapter = getStorageAdapter();
const version = await adapter.getLastModified('TESTG');
const state = await adapter.loadGame('TESTG');
await adapter.saveGame('TESTG', state, version); // { success: true, lastModified: <newer> }
await adapter.saveGame('TESTG', state, version); // { success: false, conflict: true, ... }
```

## End-to-End Test Scenario

### Scenario: Multiplayer Game with Real-Time Sync

1. **Setup**
   - Window 1: Create new game (e.g., code: "ABCDE")
   - Window 2: Enter game code "ABCDE"

2. **Test Real-Time Sync**
   - Window 1: Player 0 generates starting contract
   - Window 2: Should see the contract appear automatically
   - Window 2: Player 1 generates starting contract
   - Window 1: Should see Player 1's contract appear automatically

3. **Test Conflict Resolution**
   - Window 1: Player 0 generates private contract
   - Window 2: Player 1 generates private contract (simultaneously)
   - Both windows end on the same state: the first save to land. The other window's contract is undone there and can be drawn again

## Troubleshooting

### Real-Time Not Working
- Check browser console for subscription errors
- Verify Supabase real-time is enabled on the `games` table
- Check network tab for WebSocket connections
- Ensure both windows are using the same Supabase instance

### Conflicts Not Detected, or Updates Ignored as Stale
- Check that the trigger from `src/utils/storage/games.sql` is installed: saving a changed state should move `last_modified` forward, and changing only `metadata` should not
- Check console for conflict detection logs

## Storage Adapter Access

```javascript
// Storage adapter access
import { getStorageAdapter } from './src/utils/storage/index';
const adapter = getStorageAdapter();
```

## Expected Console Output

### Successful Real-Time Sync
```
[SupabaseAdapter.subscribeToGame] Subscribed to real-time updates for game "ABCDE"
[App] Received real-time update for game: ABCDE
[App] Updated game state from real-time subscription
```

### Conflict Detection
```
[SupabaseAdapter.saveGame] Conflict for game "ABCDE": expected version <timestamp>, stored <timestamp>. Not saved.
[saveGameState] Game "ABCDE" was saved by another device first; this save was not applied.
```

## Before going live (paused-project / dashboard link)

The lobby’s cloud-unavailable banner (paused free-tier Supabase, network failure, etc.) currently links to the **project owner’s** Supabase dashboard so a developer can sign in and resume the project. That is intentional for local/dev use only.

**Do not ship this as-is for a public or multiplayer production audience.** End users cannot resume your project, and a dashboard deep-link is not a product UX.

Before launch, replace or rework this path. Options include:

- Use a paid Supabase plan (or other hosting) that does not auto-pause, so the failure mode is rare
- Show a generic “cloud temporarily unavailable — try again later” message with no owner dashboard link
- Point support/status at a public status page or contact channel you control
- Optionally keep `VITE_SUPABASE_DASHBOARD_URL` / derived dashboard links **only in development builds** (or behind a private admin flag)

Related code: `SUPABASE_DASHBOARD_URL` in `src/config/storage.js`, cloud error UI in `src/components/LobbyScreen.tsx`, reachability helpers in `src/utils/storage/cloudErrors.ts`.
