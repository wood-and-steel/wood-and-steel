# Wood and Steel

A railroad strategy board game for 2–5 players, set in the age of steam from 1830 on, with a companion web app that runs on every player's phone.

**📖 [Read the rulebook](docs/rulebook/Wood%20and%20Steel%20Rulebook.md)** · [Quick reference](docs/rulebook/Quick%20reference.md)

<p>
  <img width="260" alt="The player app mid-game: cash and debt, every player's Railroad Ties, your engines and contracts, and the open market" src="docs/images/readme-player.webp" />
  &nbsp;
  <img width="260" alt="The Actions sheet in the player app: buy an engine or upgrade, acquire a railroad, pay for track" src="docs/images/readme-actions.webp" />
</p>

Each player starts with a two-city railroad on the East Coast. Build track, buy faster engines, and deliver goods under contract across the continent's six regions. The farther a delivery travels, the more Railroad Ties (victory points) it earns. At game start, a host goes into a lobby to start a new game and then each player joins the host's game by entering a game code or scanning a QR code on their own device.

The map, track and engines are on the tabletop board. The app handles randomness and tracking per-player game state. The randomness is dealing private and market contracts and growing the independent railroads. For each player, it tracks their cash, debt, and upgrades. 

---

## Build and run

Requires Node.js 24.

```bash
npm install
```

Create `.env.local` in the project root with your Supabase project's details (every game is stored in Supabase):

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

Start the dev server with hot reload, then open the URL it prints (usually http://localhost:5173):

```bash
npm start
```

Build the production site into `dist/`:

```bash
npm run build
```

Build the playtest version, which adds the shared map board at `/board` and bot players:

```bash
npm run build:board
```

Serve `dist/` locally to check a build before deploying:

```bash
npm run preview
```

Run the tests and the type check:

```bash
npm test
```

```bash
npm run typecheck
```

The board and the bots each need one extra Supabase table. See [docs/BUILD_AND_RUN.md](docs/BUILD_AND_RUN.md) for those, the simulator build, and deploying.

## The playtest board

The playtest build adds a shared map at `/board` for a TV or laptop on the table. It shows every railroad's track, engines, contracts and upgrades as the game plays out.

<img alt="The playtest board: the map of North America with built track, city commodities and segment prices, beside a panel for each player" src="docs/images/readme-board.webp" />

## Project layout

| Path | What's there |
| --- | --- |
| `src/stores/` | Game state (Zustand), moves, and phases |
| `src/rules/` | Prices, debt service and other rules numbers, shared by every app |
| `src/components/` | Player app screens |
| `src/board/` | Playtest board app (`/board`) |
| `src/bots/` | Playtest bot players and the bot tournament |
| `src/map/` | Map drawing shared by the player app and the board |
| `docs/` | Rulebook, design notes, and agent guides |

Contributing with an AI agent? Start at [AGENTS.md](AGENTS.md).
