# Rancour Events

Reusable live event dashboards for **Rancour PvM**.

The repository currently powers the 2026 clan bingo, but it is intended to be reused for future Rancour events rather than rebuilt for each competition.

## What the app does

The app reads event data from a Google Sheets workbook and presents it as an OSRS-inspired war-room website.

Current pages:

- `/` — event statistics landing page
- `/bingo?team=1` — team bingo board; change `team` to select another team
- `/items` — eligible bingo items and pet list

Current API endpoints:

- `GET /health` — Railway health check
- `GET /api/event` — teams, rosters, board progress, requirements, drops and bounties
- `GET /api/stats` — team and individual event leaderboards
- `GET /api/items` — item and pet catalogue

The browser refreshes live data every 60 seconds. The server also caches Google Sheet reads to reduce repeated requests.

## Current architecture

```text
Google Sheets workbook
        |
        | CSV reads via Google Visualization endpoint
        v
     server.js
        |
        +--> /api/event
        +--> /api/stats
        +--> /api/items
        |
        v
Static HTML/CSS/JS war-room UI
        |
        v
Railway deployment
```

This version deliberately keeps the frontend framework-free. Express serves the APIs and static files from `public/`.

## Repository structure

```text
RancourEvents/
├── AGENTS.md              # Instructions/context for AI coding agents
├── README.md              # Project and reuse documentation
├── package.json
├── railway.toml
├── server.js              # Sheet ingestion, parsing, APIs and page rendering
└── public/
    ├── index.html          # Team bingo board
    ├── stats.html          # Stats landing page
    ├── items.html          # Item/pet ledger
    ├── site-nav.js         # Shared persistent navigation
    └── site-nav.css        # Shared navigation styling
```

## Google Sheet contract

The current implementation expects the event workbook to retain the existing tab names and approximate layouts.

### Team sheets

Current tabs:

- `Team 01`
- `Team 02`
- `Team 03`

Important ranges/columns used by the app:

| Data | Current source |
| --- | --- |
| Tile catalogue/progress and roster | `AB:AT` |
| Drop Points per player | `AR` |
| EHB Gained per player | `AT` |
| Team drop tracking | `AX:BA` |
| Tile requirement blocks | `BG:CA` |

The roster parser excludes summary/totals rows by requiring a genuine Discord ID.

### Other tabs

| Purpose | Tab / range |
| --- | --- |
| Team-name summary/reference | `Summary Board` |
| Item and pet catalogue | `Item List` — currently read from `B:K` |
| Team/individual stats | `Bingo Stats` — currently read from `B:U` |
| Bounty rankings | `Bounty Tracker` — currently read from `B:X` |

If a future workbook changes these structures, update the parsing ranges and indexes in `server.js` rather than inserting event-specific workarounds into the frontend.

## Current UI behaviour

### Persistent navigation

The shared navigation appears across the site and contains:

- Event Stats
- each team banner/board
- Item List

Team banners show team name, player count and board progress. Selecting a team while already on the bingo page switches the active board immediately and updates the `?team=` URL.

### Team board

Each board displays 36 tiles and supports filtering by:

- completion status
- difficulty
- content/category

Clicking a tile opens a fixed-size, scrollable detail window containing:

- tile rule and metadata
- live requirement rows from the team's worksheet
- contributing drops linked to that tile
- the player who received each contributing drop

The right rail currently includes:

- Bounty Board with current leader(s)
- Clan Standings
- Recent Drops — latest 10 for the selected team
- Event Status

The left rail contains the persistent navigation and Team Roster. The roster currently shows:

- RSN
- Drop Points
- EHB Gained

## Reusing the project for a future event

The simplest reuse path is to preserve the workbook contract and change configuration rather than fork the code.

1. **Create or duplicate the new event workbook.**
   - Keep the expected tabs/ranges where practical.
   - Keep stable team IDs such as `Team 01`, `Team 02`, etc.

2. **Point the app at the new workbook.**
   - Set `EVENT_SHEET_ID` in Railway to the new spreadsheet ID.

3. **Update event presentation.**
   - event name/title
   - dates/status copy
   - team count if it changes
   - event-specific navigation entries if needed
   - branding only when intentionally changing the Rancour theme

4. **Update parsers only when the workbook schema changes.**
   - Prefer adapting `server.js` into a reusable parser over hard-coding new data into HTML.

5. **Validate before event launch.**
   - `/health` returns `200`
   - `/api/event` contains all expected teams and tiles
   - `/api/stats` contains the expected leaderboard panels
   - `/api/items` contains the expected catalogue
   - every team selector opens the correct board
   - long tile requirement lists scroll correctly
   - empty data displays an empty state rather than fake leaders/progress

6. **Deploy.**
   - Railway is connected to the GitHub repository and deploys changes from `main`.

## Environment variables

| Variable | Purpose | Default |
| --- | --- | --- |
| `EVENT_SHEET_ID` | Google Sheet workbook ID | current bingo workbook |
| `EVENT_CACHE_MS` | server-side Sheet cache duration in milliseconds | `60000` |
| `PORT` | HTTP port | `3000` locally; Railway supplies its own |

## Google Sheet access

The current implementation uses the Google Visualization CSV endpoint. The workbook therefore needs to be anonymously readable, for example:

**Anyone with the link → Viewer**

No Google credentials are sent to the browser.

For a private workbook, replace `fetchCsv()` with authenticated Google Sheets API access using a server-side service account or another trusted credential. Never expose Google credentials in frontend JavaScript.

## Local development

Requirements:

- Node.js 18+
- npm

Install and start:

```bash
npm install
npm start
```

Then open:

```text
http://localhost:3000
```

Useful checks after changes:

```bash
node --check server.js
```

There is currently no automated test suite, so verify the API endpoints and core pages manually after parser or UI changes.

## Design principles

The current visual direction is intentionally **OSRS clan war-room**, not a generic SaaS dashboard.

Keep:

- dark wood/stone textures
- parchment content surfaces
- brass/gold framing
- Rancour red for primary emphasis
- green primarily for success/completion
- serif typography
- compact game-like information density

Avoid introducing generic glassmorphism, oversized rounded cards, bright SaaS colours or unrelated design systems unless the event is intentionally being reskinned.

## Future architecture direction

The current workbook-driven design is suitable for the bingo event, but the longer-term goal is a reusable event platform where nontechnical staff can configure events without editing formulas or code.

A future canonical event model should separate:

- Event Setup
- Teams
- Challenges / Tiles
- Progress
- Submissions
- Bounties / Prizes

The website, Discord bot and RuneLite integrations should ultimately consume the same event API instead of relying on individual spreadsheet layouts.

See [`AGENTS.md`](./AGENTS.md) for implementation rules and context intended for Codex/AI development sessions.


## Clan Hub (preview)

The additive `/hub` route is a public, read-only hub using Rancour's existing Wise Old Man group (9180). It provides a searchable roster, account profiles, achievement feed, rolling/all-time leaderboards, public clan events, and recent competitions. The old root, bingo, stats, feedback and item routes remain unchanged. Bingo is now a native hub section with overview, team boards, statistics, item catalogue and pets. No event data or signup configuration is modified.

Optional server-side variables:

- `WOM_GROUP_ID` (defaults to 9180)
- `WOM_API_KEY` (optional; sent only to Wise Old Man)
- `HUB_PLUGIN_API_URL` (defaults to the existing public Rancour plugin API)

The hub only reads public events from the plugin API and explicitly filters/strips restricted roles, Discord IDs and channel fields. It does not reuse plugin member sessions, expose drops awaiting review, or provide Discord/staff write actions. Future authenticated Teams, drops, signups and staff pages should be built against the existing verified API with a distinct web OAuth session. Source failures display an unavailable state or explicitly labelled cached data.

Run `node --test tests/hub.test.js` to exercise the API projections, cache and route isolation.

For a separate Railway review service, set `HUB_PREVIEW_ONLY=1` before attaching the preview branch. This disables the old pages/APIs and feedback writes on that service, redirects its legacy event links into the integrated hub, and uses a read-only server-side proxy to the existing public event API. It does not need production credentials or change production event settings. Do not set it on the existing event service.


Integrated bingo data routes: `/api/hub/bingo/event`, `/api/hub/bingo/stats`, `/api/hub/bingo/items`. The hub serves background snapshots of allowlisted public fields, labels stale data, and omits Discord IDs and private roster metadata. In a normal deployment it uses the existing event loaders; preview mode reads the existing public bingo API. Run `node --test tests/bingo-hub.test.js` to validate the projection, cache and route behaviour.


### Cinematic welcome screen

The first visit to `/hub` in a browser-tab session opens the standalone `/hub/welcome` cinematic screen. Choosing **Explore public hub** returns to the original hub page (including valid Bingo deep links) and skips the intro for that session. The welcome route remains available for replay. The welcome marker is purely presentational and is not an authentication or authorisation mechanism. The Discord sign-in control is explicitly unavailable pending a genuine hub OAuth integration; the separate role-gated activity dashboard and RuneLite plugin sessions are not reused. No credentials, data permissions, or staff routes are changed. The intro preserves the fortress artwork and uses a local canvas perspective ember field over a timed camera, fog, crest, title and action reveal (6.8 seconds). It supports skipping, replay, saved motion settings, reduced-motion preferences and suspended background tabs. The artwork is not a streaming video.

### Hub page transitions

Hub navigation uses a scoped native View Transition when the browser supports it, with a short non-blocking entrance fallback. Top-level tabs animate their page surface and Bingo subroutes animate only the Bingo content, leaving the navigation and event heading in place. Same-origin welcome-to-hub navigation can also crossfade in compatible browsers. Navigation, data loading and browser history remain independent of the visual effects; newer route requests supersede unfinished snapshots. The header motion control applies to the landing artwork, route transitions and modal/hover effects, remembers its setting, and respects the operating system's reduced-motion preference. Background tabs suspend presentation effects. Run `node --test tests/transitions.test.js` to validate the route controller.


### Background data snapshots

The preview warms snapshots automatically and refreshes them independently of visitor traffic. Set `HUB_SNAPSHOTS_ENABLED=1` to enable this worker on a non-preview hub deployment; the existing public Bingo service is unchanged.

- Every 5 minutes: roster, competitions, public events, all five leaderboard periods, Bingo event/boards/drops and Bingo statistics.
- Every 2 minutes: achievement feed.
- Every 30 minutes: Bingo item and pet catalogues.

Leaderboard metrics are projected locally from five bulk Wise Old Man requests (one per period). Source requests are paced, capped, and backed off after rate limits. The API returns the last successful snapshot immediately, with `updatedAt`, `stale`, and `refreshing` fields; cold snapshots return HTTP 202 with a retry hint. A failed refresh does not erase the previous snapshot. Public clan event snapshots expire after 30 minutes to limit exposure of an event whose visibility changes. Bingo retains its original source update timestamp as well.

Snapshots are stored atomically outside the public web root. The default temporary directory is ephemeral on Railway container replacement. To preserve snapshots across deployments, mount a volume and set `HUB_SNAPSHOT_DIR` to its directory (or rely on `RAILWAY_VOLUME_MOUNT_PATH`). The browser caches and coalesces recent reads, preloads Bingo snapshots when idle, and checks visible data every 45 seconds without clearing the rendered view. Run `node --test tests/*.test.js` to exercise the cache and existing hub behaviour.

### Configurable Bingo event designer (planning preview)

Open `/hub#bingo/builder` or choose **Event designer** inside Bingo. This first phase is a local draft workspace, not a staff administration endpoint. It does not create public events, change signup channels, write to the old workbook, or communicate with the Discord bot. Do not enter confidential information in drafts.

- Create and duplicate up to 20 version-1 event templates; import/export portable JSON, or copy the archived board as a starting point.
- Choose 2–10 rows and columns independently, drag/swap tiles, copy tiles, configure team sizes, dates, buy-in, screenshot requirement, weighted tile points or completed-tile scoring and line bonuses.
- Each tile supports up to 24 requirements combined as ALL (AND) or ANY (OR). Rule types are exact item, drop from content, unique set, kill count, scoped points and manual verification. The current public catalogue supplies suggestions without changing the upstream data.
- The test mode adds synthetic approved evidence for one simulated team and recalculates tile/line scores locally; all evidence is discarded on reload or draft switch. It is not production scoring or a drop verification tool.
- Draft configurations persist only in local browser storage. Export a template for backup or transfer. Archive clone copies tile names, content and original rule prose; conversion into executable rule criteria must be reviewed manually. It deliberately does not copy old teams, drops or scores.

`public/hub/event-model.js` defines the versioned, portable configuration and pure validation/scoring helpers usable in both browser and Node. Evidence must be verified and scoped to event/team/tile; IDs are deduplicated across the board. Production must generate trustworthy evidence server-side with authentication and idempotent ingestion, immutable published rule versions, audit logs and a persistent database. The preview exposes no write API or publish action, so there is no unauthenticated route to modify live data. The next phase is database-backed drafts plus genuine Discord OAuth and staff-role checks; then bot integration, event publishing, and migration of archived data. Run `node --test tests/*.test.js` for rule-engine and existing hub tests.

The designer's boss/content and item targets use searchable native dropdowns populated from the existing public catalogue. Specific-item and collection-set selections default to the tile's selected content; **Include all items** allows cross-content choices and pets. Custom entry remains available when an item, boss or points category is absent. Selecting content or a target fills the tile name only when it is empty. The set editor adds/removes individual items and prevents case-insensitive duplicates. Dropdown filters and catalogue refreshes never change an already saved target, and catalogue failures do not prevent custom editing.
