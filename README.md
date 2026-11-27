# SyntaxBot

A self-hosted Discord bot that learns how a server actually talks, then generates text, memes and
comics from those patterns — on demand or automatically. It ships with 31 slash commands, a canvas
rendering engine for every image type, per-channel Markov chains in SQLite, and a Discord OAuth2 web
dashboard for server admins.

Everything in this repository is an original implementation. No third-party bot source, branding,
assets or API is used; the fonts are open-licensed (SIL OFL) and all artwork is drawn with canvas
primitives at runtime.

---

## Contents

- [Feature tour](#feature-tour)
- [Command reference](#command-reference)
- [How it works](#how-it-works)
- [Requirements](#requirements)
- [Discord application setup](#discord-application-setup)
- [Installation](#installation)
- [Configuration](#configuration)
- [First run](#first-run)
- [Dashboard](#dashboard)
- [Premium system](#premium-system)
- [Database](#database)
- [Deployment](#deployment)
- [Privacy and moderation](#privacy-and-moderation)
- [Troubleshooting](#troubleshooting)
- [Project structure](#project-structure)

---

## Feature tour

**Message generation** — a depth-2 Markov chain per channel, built from stored transitions, with
backoff, weighted starts, random restarts and phrase continuation. Each channel keeps its own
personality; nothing is ever mixed between servers.

**Image generation** — impact memes, "bruh" reactions, demotivational posters, rage comics, framed
quote cards, decorative gold-framed text, multi-panel comic strips and emoji tile images. Rendered
with `@napi-rs/canvas` from member avatars, uploads, or images the bot saw in channels it is allowed
to read.

**Automatic generation** — three independent triggers, all opt-in:

| Trigger | Configure with |
| --- | --- |
| After N learned messages in a channel | `/autogen enable every:<n>` |
| Fixed or randomised timer per channel | `/interval`, `/randominterval` |
| Server events (join, leave, boost, daily) | `/event` |

**Server configuration** — `/config`, `/read`, `/language`, `/prefix`, `/filters`,
`/togglementions`, `/togglelinks`, an interactive `/wizard`, plus `/wipe` and `/requestdata` for
privacy requests.

**Dashboard** — Discord OAuth2 login, server picker, statistics, per-channel configuration,
automation settings, filters, premium activation and an operator page for minting keys.

---

## Command reference

### Generation

| Command | Options | What it does |
| --- | --- | --- |
| `/generate` | `channel` `seed` | One sentence in the channel's style |
| `/write` | `channel` `sentences` | Up to six sentences joined into a paragraph |
| `/string begin` | `text` `channel` | Continues a phrase you provide |
| `/dialog` | `user1` `user2` `channel` `lines` | Fake conversation; uses each member's own messages when available |
| `/bugurt` | `channel` `heat` | Absurd rant with escalating shouting |

### Images

| Command | Options | Output |
| --- | --- | --- |
| `/bruh` | `user` `image` `text` `channel` | Reaction image with caption bar |
| `/impact` | `image` `top` `bottom` `channel` | Impact-font meme |
| `/demotivator` | `image` `title` `subtitle` `channel` | Black poster with framed photo |
| `/rage` | `panels` `channel` `count` | 2–4 panel rage comic with drawn faces (`text:face`, faces: `rage lol wow cringe based shock`) |
| `/jacque` | `text` `author` `image` `channel` | Framed quote card |
| `/lobster` | `text` `image` `channel` | Gold border, ornate corners, drawn lobster mark |
| `/comics` | `channel` `panels` `invented` | Strip from real recent messages or invented lines |

### Automation

| Command | Options | Notes |
| --- | --- | --- |
| `/autogen enable` | `channel` `every` | Adds a channel to automation and turns the server switch on |
| `/autogen disable` | `channel` | Removes it; server switch turns off when no channels remain |
| `/autogen types` | `list` `channel` | Comma separated: `text,impact,jacque,...` (premium types gated) |
| `/autogen test` | `channel` | Posts one generation immediately |
| `/autogen status` | — | Current channels, triggers and types |
| `/interval set` | `minutes` `max_minutes` `channel` | Timer per channel or server-wide |
| `/interval clear` / `view` | `channel` | Remove or inspect the timer |
| `/randominterval` | `enabled` `channel` | Randomise between min and max |
| `/event` | `event` `enabled` | `member_join`, `member_leave`, `boost`, `daily` |

### Booster roles

| Command | What it does |
| --- | --- |
| `/booster setup enable` | Let server boosters create one personal name-and-color role; optionally choose its default color |
| `/booster setup disable` | Stop new role creation and editing while keeping existing roles |
| `/booster setup status` | Show whether the feature is enabled and how many personal roles exist |
| `/booster create` | Create and receive a personal role; optional `name` and hex `color` |
| `/booster rename` / `/booster color` | Customize your personal role while you boost |
| `/booster share` | Share the role with another member or revoke their copy using the `action` option |
| `/booster delete` | Remove your personal role |

Server admins enable the feature with `/booster setup enable`. The bot needs **Manage Roles** and
its highest role must be above the personal roles it creates. A user must be boosting the server to
create or edit a personal role. The Discord application owner, and users listed in `ADMIN_USER_IDS`,
can create and edit one without boosting. Roles created by boosters are removed when they stop
boosting or leave; owner-override roles remain if the owner stops boosting.

### Configuration and privacy

| Command | Options | Notes |
| --- | --- | --- |
| `/config view` | — | Everything at a glance |
| `/config set` | `key` `value` | `autogen_every`, `interval`, `read`, `mentions`, `links` |
| `/config channel` | `channel` `key` `value` | Read/auto override, or `default` to inherit |
| `/config reset` | — | Defaults, corpus kept |
| `/read status` / `/read set` | `enabled` `channel` `backfill` | Channel opt-in/out; optional 200-message backfill |
| `/language` | `language` | `en` or `ru` |
| `/prefix` | `prefix` | 1–3 characters, or `none` to disable legacy commands |
| `/wizard` | — | Three-step interactive setup with channel picker |
| `/filters add` / `remove` / `list` / `clear` | `word` | Ignored while learning |
| `/togglementions` | `enabled` | Strip mentions from generated output |
| `/togglelinks` | `enabled` | Neutralise links in generated output |
| `/wipe` | `scope` `channel` `user` | Confirmation button, then permanent delete |
| `/requestdata` | `user` | Ephemeral JSON export of stored messages |

### Information

`/help`, `/information`, `/botinfo`, `/premium`, `/premium redeem key:<key>`.

All commands are guild-only and use Discord's application commands API. Server configuration and
booster-role setup require **Manage Server** (or Administrator). Boosters can manage their personal
role, and the bot owner can use the booster-role override without boosting.

### Legacy prefix commands

When a prefix is configured: `<prefix>gen`, `<prefix>write`, `<prefix>bruh [@user]`,
`<prefix>impact <top> | <bottom>`, `<prefix>jacque`, `<prefix>help`, `<prefix>info`.

---

## How it works

```
Discord gateway
   │  messageCreate
   ▼
learning pipeline ── filters ──► messages + markov(count) tables
   │                                   │
   │ counter/timer/event               │ depth-2 chain cache (LRU)
   ▼                                   ▼
autogen scheduler ───────────► generator ──► canvas renderer ──► channel.send
                                   ▲
slash commands ────────────────────┘
                                   ▲
dashboard (Express + OAuth2) ──────┘  settings, stats, filters
```

**Learning.** A message is stored only when all of these hold: guild message, not a bot/webhook/system
message, content at least four characters, reading enabled for the guild *and* channel, the bot can
view the channel and read history, the message is not a command, it contains letters/numbers, it is
not only emoji, and no custom filter word appears in it. Mentions, channel/role references, custom
emoji, timestamps, URLs and code blocks are stripped before storage.

**Generation.** Text is tokenised and padded with start/end sentinels; every two-token context gets a
weighted transition recorded in `markov`. Generation walks the chain, backs off to one token when a
pair is unseen, restarts on dead ends, and stops at sentence end or the word budget. Output is
capitalised, punctuation-spaced and passed through mention/link sanitisers.

**Independence.** Chains are keyed by `(guild_id, channel_id)`. A generation that finds the current
channel empty falls back to other learned channels *in the same guild*, never another server.

**Automatic posting.** One scheduler tick per minute walks configured guilds, so the cost is constant
rather than one timer per channel. Last-run times are stored in `meta` so restarts do not spam.

---

## Requirements

- Node.js **20+** (tested on 24)
- A Discord application with a bot user
- SQLite (bundled through `better-sqlite3`)
- ~350 MB RAM typical, more while rendering large images

---

## Discord application setup

1. Open <https://discord.com/developers/applications> → **New Application**.
2. **Bot** → **Reset Token** → copy the token into `DISCORD_TOKEN`.
3. **Bot → Privileged Gateway Intents** → enable **Message Content Intent** and **Server Members
   Intent**. Without Message Content the bot cannot learn anything.
4. **OAuth2 → General** → copy **Client ID** (`DISCORD_CLIENT_ID`) and **Client Secret**
   (`DISCORD_CLIENT_SECRET`).
5. Still in **OAuth2 → General → Redirects**, add these exact URLs:
   - `http://localhost:3000/auth/callback` for local development
   - `https://your-domain.example/auth/callback` for production

   The scheme, host and path must match `PUBLIC_URL` + `/auth/callback` exactly.
6. Invite the bot with the scopes `bot` and `applications.commands`:

   ```
   https://discord.com/oauth2/authorize?client_id=YOUR_CLIENT_ID&permissions=277025508352&scope=bot%20applications.commands
   ```

   `277025508352` covers View Channels, Send Messages, Embed Links, Attach Files, Read Message
   History, Add Reactions and Manage Messages.

---

## Installation

```bash
git clone <your-fork> syntaxbot
cd syntaxbot
npm install                 # if better-sqlite3 has no prebuilt for your platform: npm rebuild better-sqlite3
cp .env.example .env        # then edit .env
npm run fetch-assets        # downloads open-licensed fonts into assets/fonts
npm run deploy-commands     # register slash commands
npm start                   # bot + dashboard
```

`npm start` runs both the gateway client and the dashboard. Alternatives:

| Command | Runs |
| --- | --- |
| `npm run bot` | Bot only, dashboard disabled for that process |
| `npm run dashboard` | Dashboard only, in a separate process/container |
| `npm run deploy-commands` | Register commands |
| `npm run premium-key -- --days 30` | Mint a premium key |
| `npm run smoke` | self test with no Discord token needed |
| `npm run check` | Parse every source file |

Fonts are optional: without them the renderer falls back to system fonts. If the download is blocked,
copy any `.ttf` files named `Anton-Regular.ttf`, `Lato-Regular.ttf`, `Lato-Bold.ttf` into
`assets/fonts/`. Both families are licensed under the SIL Open Font License.

---

## Configuration

All configuration is environment variables; `.env` is loaded automatically.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DISCORD_TOKEN` | yes | — | Bot token |
| `DISCORD_CLIENT_ID` | yes | — | Application ID |
| `DISCORD_CLIENT_SECRET` | dashboard | — | OAuth2 secret |
| `PUBLIC_URL` | dashboard | `http://localhost:3000` | Public origin, no trailing slash |
| `SESSION_SECRET` | dashboard | dev placeholder | Long random string for session cookies |
| `DISCORD_DEV_GUILD_ID` | no | — | Register commands instantly in one guild |
| `ALLOWED_GUILD_IDS` | no | `1516423038516858971` | Personal-server lock. Comma-separated server IDs the bot may serve; empty = public |
| `DASHBOARD_ENABLED` | no | `true` | Start the web dashboard with the bot |
| `DASHBOARD_PORT` | no | `3000` | Listen port |
| `DASHBOARD_HOST` | no | `0.0.0.0` | Bind address |
| `ADMIN_USER_IDS` | no | — | Comma-separated operator IDs allowed to open `/admin` and use the booster-role owner override |
| `DATABASE_PATH` | no | `./data/syntaxbot.db` | SQLite file |
| `IMAGE_CACHE_DIR` | no | `./data/images` | Local copies of collected images, so meme generation survives expiring CDN links |
| `LOG_LEVEL` | no | `info` | `trace…error,silent` |
| `LOG_FORMAT` | no | `text` | `json` for log shippers |
| `AUTO_DEPLOY_COMMANDS` | no | `false` | Register slash commands on every boot |
| `TRUST_PROXY` | no | `false` | Set when behind nginx/Caddy/Cloudflare |

Generate a session secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## First run

1. Start the bot and confirm `logged in as …` in the log.
2. Invite it, then in your server run `/wizard` — pick channels, decide on automation, choose content
   types. The wizard backfills 200 messages per channel so generation works immediately.
3. Prefer manual setup? `/read set enabled:true channel:#general backfill:true`, then
   `/autogen enable channel:#memes every:80`, `/interval set minutes:60 max_minutes:180`,
   `/autogen types list:text,impact`.
4. Try `/generate`, `/impact`, `/bruh`, `/comics`.
5. Open the dashboard, sign in with Discord, pick the server.

For a same-server role gate, run `/verify role:@Verified channel:#verify`. Set the welcome embed with
`/welcome setup channel:#welcome`; it includes member count, invite attribution when identifiable,
account age, join time, and the member avatar. Optional `title` and `message` accept `{user}`, `{server}`,
`{memberCount}`, `{accountAge}`, `{joinedAt}`, and `{invitedBy}`; `banner` accepts an HTTPS image URL.
Invite attribution requires the bot to have Manage Server permission and is shown as Unknown when
Discord cannot identify one. Use `/welcome test` for a private preview, or set its `public` option
to `true` to show the preview in-channel. `/welcome disable` stops automatic posts.

XP and leveling commands are `/rank`, `/level`, `/xp view`, `/xpleaderboard`, `/levelrewards`,
`/xpinfo`, and `/xpboost`. Managers configure awards with `/xp config`, adjust balances with
`/xp add|remove|set|reset`, select a design with `/xp icon set`, preview designs with `/xp icon preview`,
and manage role rewards with `/xp reward set|remove`. XP is stored separately from any economy data.
The slash-command API requires `/xp view [user]` for the user-facing XP card because `/xp` also has
administrative subcommands. XP designs are PNGs in `assets/xp/` and must pass `npm run validate:xp-icons`
before a deployment can render them correctly.

Five designs ship with the bot: Star XP (`star`), Crystal XP (`crystal`), Energy XP (`energy`),
Hex XP (`hex`) and Wings of Freedom XP (`aot`). All are 512×512 transparent PNGs, rendered by
`npm run generate:xp-icons`, and each server picks the one shown on `/rank`, `/level`, `/xp view`,
`/xpleaderboard`, `/levelrewards`, `/xpinfo`, `/xpboost` and the admin XP embeds with `/xp icon set`.
`/xp icon preview` shows a design before selecting it. Icons are sent as Discord attachments, so they
render on mobile and desktop without a CDN or custom-emoji upload.

### Weekly and monthly leaderboards

`/leaderboard view period:<weekly|monthly> metric:<levels|messages>` posts a board for the current
period; add `public:false` to keep it private. `/leaderboard test` previews the same board privately
(or publicly with `public:true`) so the layout can be checked before a reset. Level boards rank XP
**earned in the period** and show each member's total level; chat boards count every message, so
they include history recorded before this version.

Managers turn on automatic delivery with `/leaderboard config channel:#leaders enabled:true`, and can
set `weekly`, `monthly`, `levels`, `messages`, `hour` (reset hour), `timezone` (IANA name, default
`UTC`), `week_start` (1 = Monday … 7 = Sunday) and `month_day`. When a period rolls over the bot posts
the finished board in that channel once and starts the next period. `/leaderboard config` with no
options shows the current setup plus the next reset times. XP period buckets begin with this version,
so weekly and monthly level boards fill as members chat; message boards use the existing daily counts.

Slash commands can take up to an hour to appear globally. During development set
`DISCORD_DEV_GUILD_ID` and deploy again for instant availability.

### Private (single-server) mode

Set `ALLOWED_GUILD_IDS` to your server ID to make the bot personal rather than
public:

```env
ALLOWED_GUILD_IDS=1516423038516858971
```

This repository ships preset to its owner's server; replace the ID or leave the
variable empty to serve a different server, or any server.

With that set the bot

- registers its slash commands as guild commands inside those servers only, so
  no other server ever sees them;
- leaves any other server it is added to, and ignores messages, interactions and
  member events from servers not on the list (the scheduler skips them too);
- rejects dashboard requests for any other server with a 403, even for users who
  have Manage Server there.

Multiple IDs are allowed (`ALLOWED_GUILD_IDS=111…,222…`). Leave it empty to run a
normal public bot.

---

## Dashboard

`PUBLIC_URL` serves:

| Route | Purpose |
| --- | --- |
| `/` | Public landing page with instance totals |
| `/auth/login`, `/auth/callback`, `/auth/logout` | Discord OAuth2 (scopes `identify guilds`) |
| `/dashboard` | Servers where you have Manage Server |
| `/dashboard/:id` | Overview: corpus size, 14-day chart, current setup |
| `/dashboard/:id/settings` | Language, prefix, toggles, generation types, intervals |
| `/dashboard/:id/channels` | Per-channel read/auto toggles and message thresholds |
| `/dashboard/:id/automation` | Automation switches, timer, event triggers, active channels |
| `/dashboard/:id/filters` | Add/remove word filters |
| `/dashboard/:id/stats` | Daily learned/generated/command counters and a table |
| `/dashboard/:id/premium` | Plan comparison and key activation |
| `/admin` | Operator-only: mint premium keys, instance totals |
| `/healthz` | JSON health probe for uptime monitors |

Security notes: session cookies are `HttpOnly`, `SameSite=Lax` and `Secure` on https; every POST form
carries a per-session CSRF token checked server-side; guild pages verify the session's guild list
(which comes from Discord's API, not from the URL); responses set CSP, `X-Frame-Options` and
`X-Content-Type-Options`. Sessions live in SQLite so restarts do not log everyone out.

The dashboard shows an invite prompt when the bot is not yet in the selected server.

---

## Premium system

Premium is an opt-in licensing layer for self-hosters, not a payment integration. You mint keys and
hand them out however you like; guilds redeem them with `/premium redeem key:<key>` or from the
dashboard.

```bash
npm run premium-key -- --days 30 --note "community event"
```

Operators listed in `ADMIN_USER_IDS` can also mint keys in the dashboard at `/admin`.

| Feature | Free | Premium |
| --- | --- | --- |
| Command cooldown | 15 s | 3 s |
| Automatic channels | 3 | 50 |
| Minimum timer | 15 min | 1 min |
| Minimum messages between posts | 30 | 5 |
| Word filters | 10 | 200 |
| Automatic generation types | 6 | 10 (`jacque`, `lobster`, `dialog`, `emoji` unlocked) |
| Emoji tile images | — | yes |
| Suggested `/write` sentences | 3 | 6 |

Free still includes every command, the whole text engine, all image commands, backfill, per-channel
chains, manual automation in three channels, filters and the dashboard. Limits live in one file:
`src/lib/premium.js`.

Premium is stored as `guilds.premium_until` (unix seconds) and extends rather than resets when a new
key is redeemed. To revoke, call `revokePremium(guildId)` from `src/lib/store.js` or set the column to
`0`.

---

## Database

SQLite in WAL mode; schema in [`db/schema.sql`](db/schema.sql) is applied on boot with
`CREATE TABLE IF NOT EXISTS`, so upgrades are safe.

| Table | Purpose |
| --- | --- |
| `guilds` | Per-server settings, plan, premium expiry |
| `channels` | Optional per-channel overrides (`NULL` = inherit) |
| `messages` | Learned corpus, pruned to the newest 5 000 per channel |
| `markov` | `(guild, channel, prefix, token) → count`; pruned of one-off transitions past 200k rows |
| `filters` | Custom ignored words |
| `stats` | Daily `learned` / `generated` / `commands` counters |
| `images` | Image URLs collected from readable channels, plus their local cache files |
| `premium_keys` | Minted keys with redemption state |
| `booster_settings` | Per-guild booster role enablement and default color |
| `booster_roles` | Personal role IDs and owner override state for cleanup |
| `sessions` | Dashboard sessions |
| `meta` | Autogen last-run times, daily-event markers, notes |

Back up by copying `data/syntaxbot.db` while the bot is stopped, or use `sqlite3 data/syntaxbot.db
".backup backup.db"` while running.

---

## Deployment

### Docker

```bash
cp .env.example .env      # set PUBLIC_URL=https://bot.example.com and the secrets
docker compose up -d --build
docker compose logs -f
```

`docker-compose.yml` mounts `./data` for the database so containers can be recreated freely. The
image runs as an unprivileged user and includes a healthcheck on `/healthz`.

### Render (managed)

`render.yaml` deploys the Docker image as a web service with a 1 GB persistent disk mounted at
`/app/data` (database and image cache):

1. Push the repository to GitHub.
2. In Render choose **New → Blueprint**, select the repository and apply `render.yaml`.
3. Fill the variables marked `sync: false`: `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`,
   `DISCORD_CLIENT_SECRET`. `SESSION_SECRET` is generated; `PUBLIC_URL` is taken from Render's
   `RENDER_EXTERNAL_URL` automatically.
4. Add `https://<service>.onrender.com/auth/callback` as an OAuth2 redirect in the Discord
   developer portal.

A Discord gateway bot must stay online, so Render's free tier (services sleep) is not enough — use
an always-on instance with the disk. The entrypoint fixes ownership of the mounted volume before
dropping to the unprivileged `node` user.

### Railway (managed worker)

`railway.json` builds the included Dockerfile as a continuously running worker. In Railway, create a
project from the private GitHub repository, then configure:

1. Add a persistent volume mounted at `/app/data`.
2. Set `DISCORD_TOKEN` to the bot token and `ALLOWED_GUILD_IDS` to the private server ID.
3. Set `DASHBOARD_ENABLED=false` unless you have configured Discord OAuth for the dashboard.
4. Set `DATABASE_PATH=/app/data/syntaxbot.db` and `IMAGE_CACHE_DIR=/app/data/images` so SQLite
   data and collected images survive restarts and redeploys.
5. Deploy the service and check its logs for `ready`.

The dashboard is optional; this worker does not need a public domain or an exposed HTTP port.

### systemd

```bash
sudo useradd --system --create-home --home-dir /srv/syntaxbot syntaxbot
sudo rsync -a --exclude node_modules --exclude .env ./ /srv/syntaxbot/
cd /srv/syntaxbot && sudo -u syntaxbot npm ci --omit=dev && sudo -u syntaxbot npm run fetch-assets
sudo cp deploy/syntaxbot.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now syntaxbot
sudo journalctl -u syntaxbot -f
```

`deploy/syntaxbot.service` sets `Restart=always`, reads `/srv/syntaxbot/.env`, and applies basic
hardening.

### Reverse proxy (nginx + TLS)

```nginx
server {
  listen 443 ssl http2;
  server_name bot.example.com;

  ssl_certificate     /etc/letsencrypt/live/bot.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/bot.example.com/privkey.pem;

  location / {
    proxy_pass         http://127.0.0.1:3000;
    proxy_set_header   Host $host;
    proxy_set_header   X-Forwarded-Proto $scheme;
    proxy_set_header   X-Forwarded-For $proxy_add_x_forwarded_for;
  }
}
```

Then set `PUBLIC_URL=https://bot.example.com`, `TRUST_PROXY=true`, restart, and add the https
callback URL in the Discord developer portal.

### Scaling

The gateway connection should run as a single shard for small/medium bots; for large bots use
discord.js `ShardingManager` to run `src/index.js` per shard. Shards can share one SQLite file on
local disk, but for multiple hosts switch `src/lib/db.js` to a networked database (the store layer is
the only file that touches SQL). Automatic generation timers are in-process, so run the scheduler in
exactly one process per guild — the simplest deployment is one bot process plus any number of
stateless dashboard processes, or one combined process as shipped.

### Updating

```bash
git pull
npm ci --omit=dev
npm run deploy-commands   # only when command definitions change
sudo systemctl restart syntaxbot
```

---

## Privacy and moderation

- Only guild text channels the bot can read **and** that are enabled for reading are stored. Channels
  can be excluded with `/read set enabled:false channel:#…` or per-channel settings in the dashboard.
- Bot messages, webhooks, system messages and commands are never stored.
- Mentions, links and custom emoji are stripped from the corpus; links are never learned.
- Generated content is sanitised, and `@everyone`/`@here` are broken up unless mentions are enabled.
- `/requestdata` exports a member's stored messages as an ephemeral JSON file.
- `/wipe` deletes a channel, a member, all images or the entire server's data after a confirmation
  click.
- Generated text is fictional. Keep the bot’s output moderated as you would any member’s: `/filters`,
  `/togglementions` and channel exclusion are the intended controls.

If you operate this bot for others, publish a privacy notice describing what is stored, for how long
(5 000 messages per channel, 3 000 images per server) and how to request deletion.

---

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| “I have nothing learned here yet” | Reading disabled, channel excluded, or the corpus is empty. Run `/read set enabled:true backfill:true` in that channel. |
| Generation is nonsense | Too little text. A few hundred messages make a large difference; exclude meme channels. |
| Slash commands missing | Run `npm run deploy-commands`; global commands can take an hour. Use `DISCORD_DEV_GUILD_ID` for instant registration. |
| Bot does not react to messages | Message Content intent is off in the developer portal, or it lacks View Channel / Read Message History. |
| Dashboard login fails | Redirect URL mismatch. It must equal `PUBLIC_URL/auth/callback` exactly, including scheme. |
| Dashboard redirects in a loop | `PUBLIC_URL` is https but the proxy is not forwarding `X-Forwarded-Proto`; set `TRUST_PROXY=true`. |
| Images look bland / text is wrong | Fonts missing. Run `npm run fetch-assets`. |
| `better-sqlite3` fails to load | `npm rebuild better-sqlite3` (needs a C++ toolchain if no prebuilt exists). |
| Automatic posts never appear | Channel not enabled with `/autogen enable`, server switch off, or missing Send Messages. `/autogen test` reports it. |

Logs go to stdout/stderr as `timestamp LEVEL [scope] message`; use `LOG_FORMAT=json` for structured
collection.

---

## Project structure

```
db/schema.sql              SQLite schema
src/index.js               gateway client, events, startup
src/lib/                   config, db, store, markov, learning, generator, autogen, filters,
                           premium, i18n, permissions, media, cooldown, logger
src/render/                canvas helpers and every image renderer
src/commands/              one file per command + registry, deploy, legacy prefix handler
src/dashboard/             express app, OAuth, session store, server-rendered views
scripts/                   smoke test, syntax check, fonts, premium key minting
deploy/                    systemd unit
assets/fonts/              open-licensed fonts (downloaded)
data/                      SQLite database (created at runtime, gitignored)
```

### Testing

```bash
npm run check   # parse all files
npm run smoke   # 64 checks: schema, learning, generation, filters, premium, all renderers, command bodies,
                # command registry, dashboard routes
```

The smoke test needs no Discord token, creates a throwaway database in `data/`, and exits non-zero on
failure.

---

## License

MIT — see [LICENSE](LICENSE). Fonts in `assets/fonts/` are licensed under the SIL Open Font License
1.1 by their authors. You are responsible for how you operate the bot and for complying with Discord's
Developer Terms and your local privacy law.
