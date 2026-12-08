# SyntaxBot

A self-hosted Discord bot that learns how a server actually talks, then generates text, memes and
comics from those patterns — on demand or automatically. It ships with 54 slash commands, a canvas
rendering engine for every image type, per-channel Markov chains in SQLite, a staff promotion and quota
system, member vouches, bot-owner controls, an **Attack on Titan: Revolution** values and trade help
desk, and a Discord OAuth2 web dashboard for server admins.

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
| Fixed or randomised timer per channel | Dashboard timer + `/randominterval` |
| Server events (join, leave, boost, daily) | `/event` |

**Server configuration** — `/config`, `/read`, `/language`, `/prefix`, `/filters`,
`/togglementions`, `/togglelinks`, an interactive `/wizard`, plus `/wipe` and `/requestdata` for
privacy requests.

**Attack on Titan: Revolution help desk** — ping the bot, ping any role the bot holds, or reply to one
of its messages and it asks what kind of AOTR help you need, then answers from a 13-topic menu covering
item values, trades, families, perks, artifacts, serums, missions, raids, Waves, prestige, currencies,
gamepasses and beginner controls. The same data powers `/aotr value`, `/aotr trade`, `/aotr top`,
`/aotr search` and `/aotr guide`, so a price never disagrees with itself. Values are community
estimates in Emperor’s Keys shipped in `src/lib/aotr-data.js`; update that one file to refresh them.

**PDF value database** — `/values` opens an interactive browser built only from the supplied
`Value list file compresssed.pdf`: Families (13), Perks (38) and Leaderboards (15). Pick a category,
pick an item, and the bot posts that item’s own card with rarity, value, demand, trend, tax and image.
The list paginates, has Back and Main Menu buttons, is locked to the member who opened it and expires
after 15 minutes. Counts and every field live in `src/lib/aotr-value-db.js`; missing fields read
“Not listed” and nothing is estimated. Pinging the bot with a value question (for example
`@SyntaxBot what is a Reiss worth`) gets a short, casual answer from the same PDF data.

**AOTR build database** — `/builds` is a separate browser for verified builds. Pick a family, then a build, and the bot posts its own full card: build information, family effects, serum and skills, perks, memory scrolls, artifacts, skill tree and damage report. Only the supplied Builds 001–003 are present. Anything that was not supplied is rendered as “Not provided” rather than invented, and damage values stay unknown until they are verified. The data lives in `src/lib/builds-data.js` so new builds can be appended without touching the UI.

**Titan Shards RPG** — a server economy stored in SQLite. Members earn Titan Shards with `/daily`, `/work`, `/fish`, `/hunt`, `/mine`, `/beg`, `/crime`, `/explore` and `/scavenge`, risk them with `/rob` and `/invest`, and claim drops with `/pick`. `/shop` browses roles, equipment, cigarettes, apartments, buildings, jets, yachts and infrastructure; `/roll` spends 250 Shards on a roll pool that restocks every UTC day. Inventory, gear, role cards, merging up to Class 30, member listings with `/market`, selling to the bot with `/bracket`, and wealth tools (`/balance`, `/assets`, `/rich`, `/cd`, `/b`) all use the same atomic wallet.

**Staff team** — `/staff` defines an ordered rank ladder with weekly and monthly message or XP quotas
plus a monthly ticket quota per rank, a customisable promotion-announcement template with `{placeholders}`,
an announcement channel and a private log channel. `/promote` moves the member between rank roles, removes
the old ones and posts the announcement. `/ticket add` logs tickets a staff member handled, and
`/staffquota` shows every staff member's messages and tickets for the month, worst first. The same flow is
available through `Ppromote` for servers that type.

**Vouches** — `/vouch add` records a vouch with a reason, posts it in the configured channel, blocks
duplicate vouches from the same member, and keeps a running total. Only the bot owner may vouch for
themselves. `/vouch list` shows a
member’s reputation, `/vouch config` sets the channel and rules, and `/vouch remove` removes a vouch with a
reason.

**Bot owners** — `/deploy`, `/premium`, `/wipe`, `/botowner`, `/botjoin` and `/renamecommand` are
reserved for the bot owner, except
`/premium redeem`, which any member with **Manage Server** may use. `/deploy` re-registers the slash
commands in Discord without a restart. The permanent owner comes from `BOT_OWNER_IDS` (default
`1241262207795331106`); `/botowner add` grants the same access to another member and
`/botowner remove` takes it back. `/botowner role` gives the original bot owner (the first entry in
`BOT_OWNER_IDS`) the bot's highest assignable role in every server the bot is in. `/botjoin` adds the bot to any server and keeps it there;
`/renamecommand` renames any slash command.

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
| `/comics` | `channel` `panels` `invented` | Strip from real recent messages or invented lines |

### Automation

| Command | Options | Notes |
| --- | --- | --- |
| `/autogen enable` | `channel` `every` | Adds a channel to automation and turns the server switch on |
| `/autogen disable` | `channel` | Removes it; server switch turns off when no channels remain |
| `/autogen types` | `list` `channel` | Comma separated: `text,impact,jacque,...` (premium types gated) |
| `/autogen test` | `channel` | Posts one generation immediately |
| `/autogen status` | — | Current channels, triggers and types |
| `/randominterval` | `enabled` `channel` | Randomise between the min and max timer set in the dashboard |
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
| `/filters add` | `word` | Ignored while learning |
| `/togglementions` | `enabled` | Strip mentions from generated output |
| `/togglelinks` | `enabled` | Neutralise links in generated output |
| `/wipe` | `scope` `channel` `user` | Confirmation button, then permanent delete |
| `/requestdata` | `user` | Ephemeral JSON export of stored messages |

### Attack on Titan: Revolution

| Command | Options | What it does |
| --- | --- | --- |
| `/aotr value` | `item` | Full card for one item, family, perk, artifact or serum: value, rarity, demand, notes |
| `/aotr trade` | `offer` `want` | Prices both sides in keys, shows win / fair / loss and the difference |
| `/aotr top` | `category` | Most valuable items, optionally limited to cosmetics, families, perks, artifacts or serums |
| `/aotr search` | `query` | Finds items by partial name, including common misspellings |
| `/aotr guide` | `topic` | Any of the 13 help-desk guides |
| `/values` | — | Interactive PDF value browser: Families, Perks, Leaderboards |

**The PDF value browser.** `/values` posts a category menu; choosing Families, Perks or Leaderboards
shows a paginated list, and choosing an item opens its own embed with rarity, category, value, demand,
trend and tax. Every component id carries the opening member’s id and open time, so another member
cannot drive the menu and a menu older than 15 minutes answers “expired” instead of editing.

**The ping help desk.** Mention the bot, mention a role it holds, or reply to one of its messages and it
answers with the help-desk embed and a 13-option select menu. Picking an option posts that guide
privately. `@everyone` and `@here` are ignored so announcements are not spammed. Each member can trigger
it once every 45 seconds; the same menu opens with the `P` prefix: `Paotr` or `!aotr`.

Trade input is forgiving: `2 Helos`, `Helos x2`, `Helos 2`, comma- or `+`-separated lists, and item
names are matched case-insensitively. Unrecognised items are listed as “not priced” instead of being
silently dropped.

All values live in `src/lib/aotr-data.js` — families, perks, artifacts, serums, cosmetics, crates, market
items, gamepasses, raids, missions, maps, currencies and guides. Edit that file to refresh the snapshot;
both the command and the ping menu read it.

The PDF-only value database lives in `src/lib/aotr-value-db.js` (records) and `src/lib/aotr-values-ui.js`
(menu and cards). Only Families, Perks and Leaderboards are included there, exactly as printed in the
supplied PDF; the PDF’s other categories are deliberately left out.

### AOTR builds

| Command | Options | What it does |
| --- | --- | --- |
| `/builds` | — | Family → build browser with full build cards, Back and Main Menu buttons |

Builds are stored separately from the RPG in `src/lib/builds-data.js`; only Builds 001–003 are imported. Unsupplied serum effects, perk level-10 stats, scroll buffs, artifact rolls and damage numbers render as “Not provided”.

### Titan Shards

| Command | Options | What it does |
| --- | --- | --- |
| `/daily` `/work` `/fish` `/hunt` `/mine` `/beg` `/crime` | — | Earning commands with persistent cooldowns, reward ranges and penalties |
| `/explore` `/scavenge` | — | Rewards with a chance to create a server drop |
| `/pick` | — | Claim the newest unclaimed drop |
| `/rob` | `member` | 50% robbery attempt, 5–15% of the target’s wallet, 1 hour cooldown, 24 hour ward protection |
| `/invest` | `amount` | Stake 100–25,000 Shards on a venture with four outcomes |
| `/give` | `member` `amount` / `item` / `gear_id` | Confirmed transfer of Shards, role cards, rank cards or unequipped gear |
| `/balance` `/bal` `/b` | — | Wallet, level and earning guide |
| `/earning` `/cd` | `command` (for `/cd`) | All earning methods or your saved cooldowns |
| `/assets` `/rich` | — | Net worth breakdown and the richest members |
| `/shop` | `roles` `equipment` `cigarettes` `apartments` `buildings` `jets` `yachts` `infrastructure` | Paginated shop with Buy confirmation |
| `/shop restock` | — | **Manage Server:** refill roll stock |
| `/roll` | `action` | Roll or inspect daily stock |
| `/inventory` `/inv` | — | Role cards, gear, items and property |
| `/role manage` | `role` `action` | Equip or hide an owned role card |
| `/role give` | `role` `member` | Gift an unequipped role card |
| `/show` `/sword` `/armor` `/foot` `/helmet` `/rings` | `category` (for `/show`) | Equipment by category, class, durability and equipped state |
| `/merge` | `sword` `helmet` `armor` `boots` `ring` | Merge three matching unequipped pieces into the next class (max 30) |
| `/market` | `browse` `list` `buy` `cancel` | Member market for roles, rank cards and spare rings |
| `/bracket` | `item` or `ring_id` | Confirmed sale of spare items to the bot at 50% catalogue value |

All balance changes are transactional and constrained to non-negative values. Cooldowns, roll stock, inventory and listings persist in SQLite across restarts.

### Staff team

| Command | Options | What it does |
| --- | --- | --- |
| `/staff config` | `announcement_channel` `log_channel` `announce` `ping` | Where promotions are posted, where they are logged, and the defaults |
| `/staff message view` / `edit` / `reset` | — | Read, edit in a popup, or restore the announcement template |
| `/staff rank set` | `role` `label` `position` `weekly` `monthly` `monthly_tickets` `metric` | Add or update a rung on the ladder |
| `/staff rank remove` / `list` | `role` | Remove a rank, or show the ladder and its targets |
| `/promote` | `member` `rank` `previous` `reason` `channel` `announce` `ping` `remove_previous` | Move the member to the new rank, drop the old staff roles and post the announcement |
| `/staffquota` | `period` `user` | Monthly message and ticket progress for every staff member, behind-quota first |
| `/ticket add` / `remove` / `view` | `member` `count` | Log tickets a staff member handled this month (Manage Server to log or view others) |

The template supports `{member}`, `{memberName}`, `{memberId}`, `{promotedBy}`, `{promotedByName}`,
`{previousRank}`, `{newRank}`, `{removedRoles}`, `{reason}`, `{server}` and `{date}`. A typo’d
placeholder stays visible as written instead of silently disappearing.

### Vouches

| Command | Options | What it does |
| --- | --- | --- |
| `/vouch` | `user` `reason` | Vouch for a member (5–300 character reason); posts a confirmation and increments their total |
| `/vouches` | `user` | Show a member’s vouch count and recent vouches |
| `/vouchconfig` | — | Pick the vouch channel and review the rules |
| `/vouchremove` | `user` `reason` | Remove the latest vouch with an audit reason |

Self-vouches are allowed only for the bot owner; repeated vouches from the same member for the same
target are rejected.

### Bot owners

`/deploy`, `/premium`, `/wipe`, `/botowner`, `/botjoin` and `/renamecommand` only work for bot owners —
with one exception: `/premium redeem` is open to anyone with **Manage Server**, so a guild can activate a
key without the owner. `/deploy` re-registers the slash commands (private mode keeps them in
`ALLOWED_GUILD_IDS` plus servers approved with `/botjoin`, else `DISCORD_DEV_GUILD_ID`, else global).
`/botowner list` shows every owner, `/botowner add` and `/botowner remove` manage the added ones, and
`/botowner role` gives the original bot owner (the first entry in `BOT_OWNER_IDS`) the bot's highest
assignable role in every server the bot is in; only that account may run it. Owners listed in
`BOT_OWNER_IDS` are permanent and cannot be removed in Discord.

`/botjoin server_id:<id>` generates an invite link for that server, approves it at runtime and registers
its commands; `/botjoin server_id:<id> remove:true` stops serving it. The bot never leaves a server on
its own — an unapproved server is ignored until it is approved.

`/renamecommand command:<name> name:<new name>` renames any slash command for everyone without touching
the code; `/renamecommand reset:true` restores the original. Renames are stored in the database,
survive restarts, and are re-registered immediately.

### Information

`/help`, `/information`, `/botinfo`, `/premium`, `/premium redeem key:<key>`.

All commands are guild-only and use Discord's application commands API. Server configuration and
booster-role setup require **Manage Server** (or Administrator). Boosters can manage their personal
role, and the bot owner can use the booster-role override without boosting.

### Legacy prefix commands

When a prefix is configured: `<prefix>gen`, `<prefix>write`, `<prefix>bruh [@user]`,
`<prefix>impact <top> | <bottom>`, `<prefix>help`, `<prefix>info`,
`<prefix>promote`, `<prefix>vouch` and `<prefix>aotr`. The prefixes `,`, `.` and `?` are always
accepted too, so `,help`, `.promote`, `?aotr` and `?staff quota check` work on every command without
changing the server setting; the historical `P` and `p` prefixes still work as well.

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
   Intent**. Without Message Content the bot cannot learn anything, and it cannot read the text of a
   message that pings it.
4. **OAuth2 → General** → copy **Client ID** (`DISCORD_CLIENT_ID`) and **Client Secret**
   (`DISCORD_CLIENT_SECRET`).
5. Still in **OAuth2 → General → Redirects**, add these exact URLs:
   - `http://localhost:3000/auth/callback` for local development
   - `https://your-domain.example/auth/callback` for production

   The scheme, host and path must match `PUBLIC_URL` + `/auth/callback` exactly.
6. Invite the bot with the scopes `bot` and `applications.commands`:

   ```
   https://discord.com/oauth2/authorize?client_id=YOUR_CLIENT_ID&permissions=277293952064&scope=bot%20applications.commands
   ```

   `277293952064` covers View Channels, Send Messages, Embed Links, Attach Files, Read Message
   History, Add Reactions, Manage Messages and Manage Roles. Discord shows this permission prompt before
   the bot joins; if Manage Roles is deselected, the bot asks the server for it again when it joins.

---

## Installation

```bash
git clone <your-fork> syntaxbot
cd syntaxbot
npm install                 # if better-sqlite3 has no prebuilt for your platform: npm rebuild better-sqlite3
cp .env.example .env        # then edit .env
npm run fetch-assets        # downloads open-licensed fonts into assets/fonts
npm run deploy-commands     # register slash commands (optional: the bot also does this on boot)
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
| `npm run check:aotr` | Check the AOTR help desk, pricing, owner gate and vouch rules |
| `npm run check:values` | Check the PDF value database, menus, pagination, ownership and expiry |
| `npm run check:upgrade` | Check ticket quotas, command renames and the runtime guild allowlist |
| `npm run check:dashboard` | Exercise every dashboard route and form against a live server |
| `npm run check:commands` | Run every slash command against a mocked interaction and assert it responds |
| `npm run check:rpg` | Check RPG schema, atomic wallets, cooldowns, shop, merges, rolls, market, bracket, robbery, drops and restart persistence |
| `npm run check:builds` | Check the three build records, all card sections, menu ownership and expiry |
| `npm run check:shop` | Check every shop page, purchase confirmation, pagination and bracket sale |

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
| `ALLOWED_GUILD_IDS` | no | `1516423038516858971` | Personal-server lock. Comma-separated server IDs the bot may serve; empty = public. Owners can approve more at runtime with `/botjoin` |
| `BOT_OWNER_IDS` | no | `1241262207795331106` | Permanent bot owners allowed to run `/deploy`, `/premium`, `/wipe` and `/botowner` |
| `DASHBOARD_ENABLED` | no | `true` | Start the web dashboard with the bot |
| `DASHBOARD_PORT` | no | `3000` | Listen port |
| `DASHBOARD_HOST` | no | `0.0.0.0` | Bind address |
| `ADMIN_USER_IDS` | no | — | Comma-separated operator IDs allowed to open `/admin` and use the booster-role owner override |
| `DATABASE_PATH` | no | `./data/syntaxbot.db` | SQLite file |
| `IMAGE_CACHE_DIR` | no | `./data/images` | Local copies of collected images, so meme generation survives expiring CDN links |
| `LOG_LEVEL` | no | `info` | `trace…error,silent` |
| `LOG_FORMAT` | no | `text` | `json` for log shippers |
| `AUTO_DEPLOY_COMMANDS` | no | `true` | Register slash commands on every boot. Set `false` to register only with `npm run deploy-commands` |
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
   `/autogen enable channel:#memes every:80`, `/autogen types list:text,impact`, and set the
   automatic timer from the dashboard.
4. Try `/generate`, `/impact`, `/bruh`, `/comics`.
5. Open the dashboard, sign in with Discord, pick the server.

For a same-server role gate, run `/verify role:@Verified channel:#verify`. New verification messages use a
Discord OAuth link (read-only `identify`/`guilds` scopes), so the bot confirms the account before granting
the role. `/verify setup` also configures onboarding questions, saves a restorable snapshot, and posts the
gate; `/verify backup` refreshes that snapshot and `/verify restore` recreates missing roles/channels and
re-grants Verified to the recorded roster after a nuke. Run `/verify onboarding:true` to change the
onboarding questions without touching the gate. Set the welcome embed with
`/welcome setup channel:#welcome`; it includes member count, the inviter and their total invites when
identifiable, account age, join time, and the member avatar. Optional `title` and `message` accept
`{user}`, `{server}`, `{memberCount}`, `{accountAge}`, `{joinedAt}`, and `{invitedBy}`; `banner` accepts an
HTTPS image URL. Invite attribution requires the bot to have Manage Server permission; when Discord
cannot identify the inviter, the inviter field and `{invitedBy}` stay blank. Use `/welcome test` for a private preview, or set its `public` option
to `true` to show the preview in-channel. `/welcome disable` stops automatic posts.

XP and leveling commands are `/rank`, `/xp info`, `/xpleaderboard`, `/levelrewards`,
and `/xpboost`. Managers configure awards with `/xp config`, adjust balances with
`/xp add|remove|set|reset`, select a design with `/xp icon set`, preview designs with `/xp icon preview`,
and manage role rewards with `/xp reward set|remove`. XP is stored separately from any economy data.
The slash-command API requires `/xp view [user]` for the user-facing XP card because `/xp` also has
administrative subcommands. XP designs are PNGs in `assets/xp/` and must pass `npm run validate:xp-icons`
before a deployment can render them correctly.

Five designs ship with the bot: Star XP (`star`), Crystal XP (`crystal`), Energy XP (`energy`),
Hex XP (`hex`) and Wings of Freedom XP (`aot`). All are 512×512 transparent PNGs, rendered by
`npm run generate:xp-icons`, and each server picks the one shown on `/rank`, `/xp view`,
`/xpleaderboard`, `/levelrewards`, `/xp info`, `/xpboost` and the admin XP embeds with `/xp icon set`.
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
`DISCORD_DEV_GUILD_ID` and deploy again for instant availability. In private mode the bot registers
guild commands in `ALLOWED_GUILD_IDS` instead, which is instant. Commands are re-registered on every
boot by default, so a restart is enough after an update.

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
- never leaves a server on its own, but ignores messages, interactions and member
  events from servers not on the list (the scheduler skips them too); the owner
  approves extra servers at runtime with `/botjoin server_id:<id>`;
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
| `/dashboard/:id/welcome` | Join embed: channel, title, message, banner and live preview |
| `/dashboard/:id/leveling` | XP rate, cooldown, daily bonus, icon, boosts, level roles, member XP |
| `/dashboard/:id/leaderboards` | Automatic weekly/monthly boards, time zone and reset rules |
| `/dashboard/:id/staff` | Announcement template, rank ladder, quotas and promotion log |
| `/dashboard/:id/vouches` | Vouch rules, embed colour, leaderboard and moderation |
| `/dashboard/:id/moderation` | Moderation totals and the recent action feed |
| `/dashboard/:id/boosters` | Personal booster-role switch, colour and tracked roles |
| `/dashboard/:id/data` | Delete a channel's corpus, one member's messages, images or everything |
| `/dashboard/:id/premium` | Plan comparison and key activation |
| `/admin` | Owner panel: bot health, instance totals, bot owners, premium keys and which commands stay owner-only |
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

Bot owners can also mint keys in the owner panel at `/admin`, together with bot health, the owner
list and the owner-only command configuration. Accounts in `ADMIN_USER_IDS` keep access to the same
panel for backwards compatibility.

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
| `staff_settings` | Promotion announcement/log channels, default toggles, message template |
| `staff_ranks` | Staff ladder: role, label, position, weekly/monthly quota, metric |
| `staff_promotions` | Promotion log with the actor, old and new rank and reason |
| `vouch_settings` | Vouch channel and per-guild rules |
| `vouches` | Member vouches with author, reason and timestamp |
| `rpg_users` | Titan Shards wallet, XP, level and robbery protection per guild member |
| `rpg_cooldowns` | Persistent earning, robbery and investment cooldowns |
| `rpg_inventory` | Stackable cards, cigarettes, property and items |
| `rpg_gear` | Physical swords, helmets, armor, boots and rings (Class 1–30) |
| `rpg_collectibles` | Owned role cards and their equipped state |
| `rpg_card_roles` | Discord roles created by the bot for role cards |
| `rpg_market` | Active member listings for roles, cards and spare rings |
| `rpg_roll_stock` / `rpg_roll_state` | Per-guild roll stock and last UTC restock day |
| `rpg_rolls` | Roll history |
| `rpg_drops` | Active and claimed Titan Shard drops |
| `rpg_transactions` | Audit trail for every wallet movement |
| `bot_owners` | Extra bot owners added with `/botowner add` |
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

Commands are also registered automatically at startup, so a restart after `git pull` is enough in
most deployments.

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
| Slash commands missing | The bot registers commands on every boot by default (`AUTO_DEPLOY_COMMANDS=true`), so restart the host and watch the log for `registered N commands`. If it logs a registration error, re-invite it with the `applications.commands` scope. Global commands can take up to an hour; `DISCORD_DEV_GUILD_ID` or private mode makes them instant. Discord also caches the list — press Ctrl+R in the client. |
| New commands missing but old ones work | The host is still running the previous build. Pull `main` and restart/redeploy the service; commands are re-registered during startup. |
| Bot does not react to messages | Message Content intent is off in the developer portal, or it lacks View Channel / Read Message History. |
| Bot ignores pings and the AOTR menu never appears | Check, in order: the message is in a server listed in `ALLOWED_GUILD_IDS` (private mode ignores everything else); Message Content intent is enabled; the bot can View Channel, Send Messages and Embed Links there; it was pinged as a user, a reply, or a role it holds (not `@everyone`); the same member has not triggered it in the last 45 seconds. The log prints `AOTR help desk opened for …` on every accepted ping, and a detailed error if the reply could not be sent. |
| Ping works but a menu option fails | The selected guide hit a data problem; the log shows `command /aotr failed`. Values live in `src/lib/aotr-data.js`. |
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
src/index.js               gateway client, events, startup, command registration
src/lib/                   config, db, store, markov, learning, generator, autogen, filters,
                           premium, i18n, permissions, media, cooldown, logger,
                           staff (ranks, quotas, promotion), vouches, owners, ping, guild-access,
                           command-names (owner renames),
                           aotr-data (values and guides), aotr (search, prices, trade), aotr-help (menu),
                           aotr-value-db (PDF records), aotr-values-ui (browser), aotr-answers (short replies)
src/lib/guild-access.js     runtime server allowlist for /botjoin
src/lib/command-names.js    owner command-rename store and alias resolution
src/render/                canvas helpers and every image renderer
src/commands/              one file per command + registry, deploy, legacy prefix handler
src/dashboard/             express app, OAuth, session store, server-rendered views
scripts/                   smoke test, AOTR/value/upgrade/RPG/build checks, syntax check, fonts, premium key minting
deploy/                    systemd unit
assets/fonts/              open-licensed fonts (downloaded)
data/                      SQLite database (created at runtime, gitignored)
```

### Testing

```bash
npm run check        # parse all files
npm run smoke        # 84 checks: schema, learning, generation, filters, premium, all renderers, command
                     # bodies, command registry, dashboard routes
npm run check:aotr   # ping trigger, cooldown, 13 AOTR guide embeds, /aotr payload, strict item
                     # matching, trade calculator, /deploy + owner gate, vouch rules on an in-memory DB
npm run check:values # 13 families / 38 perks / 15 leaderboards, every card and page within Discord
                     # limits, menus, pagination, wrong-user and expired interactions, short answers
npm run check:upgrade # ticket quotas, command renames and the runtime guild allowlist
npm run check:rpg    # RPG tables, atomic transactions, cooldowns, shop, rolls, market and persistence
npm run check:builds # exactly Builds 001–003, full cards, menu ownership and expiry
npm run check:shop   # shop pages, buy confirmation, pagination, bracket sale and expiry
```

All tests need no Discord token; the smoke test creates a throwaway database in `data/`. Each exits
non-zero on failure.

---

## License

MIT — see [LICENSE](LICENSE). Fonts in `assets/fonts/` are licensed under the SIL Open Font License
1.1 by their authors. You are responsible for how you operate the bot and for complying with Discord's
Developer Terms and your local privacy law.
