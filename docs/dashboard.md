# Dashboard

The web dashboard controls every module the bot exposes in Discord. It is
server-rendered Express with no client framework, no CDN and no build step, so
it runs from the same process as the bot (`npm start`) or on its own
(`npm run dashboard`).

Sign in with Discord; you see the servers where you have **Manage Server**. Every
page re-checks that permission against the live guild on each request, so losing
the role ends dashboard access immediately.

## Pages

| Tab | What it controls |
| --- | --- |
| Overview | Corpus size, 14-day activity chart, current setup, plan |
| Settings | Language, prefix, messages between posts, timers, generation types, mention/link rules |
| Channels | Per-channel read and automatic-generation overrides |
| Automation | Master switches, timer range, event triggers, active channels |
| Welcome | Join embed: channel, title, message, banner, with a live placeholder preview |
| Leveling | XP rate, cooldown, daily goal and bonus, icon design, XP boosts, level role rewards, member XP adjustments, top members |
| Leaderboards | Automatic weekly/monthly delivery: channel, periods, metrics, reset hour, time zone, week start, month day, next reset times, current period preview |
| Staff | Announcement and log channels, default toggles, announcement template with placeholders, the rank ladder with quotas, promotion log |
| Vouches | Vouch and log channels, cooldown, minimum account age, required role, embed colour, self-vouch switch, leaderboard, recent feed, remove a vouch |
| Moderation | Totals for 7 days, 14 days and all time per action, plus recent actions |
| Boosters | Personal booster-role switch, default colour, tracked roles |
| Data | Stored counts, and deletion of a channel's corpus, one member's messages, all images, or everything |
| Premium | Plan comparison and key activation |
| Owner panel (`/admin`) | Bot owners only: bot health and uptime, instance totals, premium keys, the bot-owner list, and which commands stay owner-only |

The current tab is highlighted, and every page links to the others. Signed-in bot owners get an
**Owner panel** link in the header; operator accounts listed in `ADMIN_USER_IDS` can open the same
page for backwards compatibility.

## Owner-only commands

The list starts as `/botowner`, `/deploy`, `/premium` and `/wipe`. In the owner panel, tick any
command to make it owner-only or untick it to open it to everyone, then save. The list is stored in
the `meta` table and read on every interaction, so a change applies immediately without a restart.
`/botowner` is always kept in the list — the command that manages owners must never be available to
non-owners — and `/premium redeem` stays open to server managers so a guild can activate the key it
was given.

## Validation rules

- Channels and roles must belong to the selected server. The handlers resolve
them from the live guild cache, so a crafted form cannot write a setting that
points at another server's channel or role.
- Numbers are clamped to the ranges the Discord commands accept; XP `min` and
`max` are reordered rather than rejected.
- Time zones must be valid IANA names; colours must be `#rrggbb`.
- `/premium` redemption and the destructive Data actions require the exact word
`DELETE` in the confirmation box.
- Every POST carries a per-session CSRF token; a stale or missing token gets a
403 page instead of applying the change.

## Tests

```bash
npm run check:dashboard
npm run check:commands
```

41 dashboard checks against a live Express server and an in-memory database:
every page is fetched signed-in, every POST is exercised with a valid CSRF token,
and the assertions read back the stored rows. It also covers refusals — foreign
channels and roles, an invalid time zone, enabling leaderboards without a
channel, deletions without the confirmation word, POSTs without a token, and
signed-out access to a module page — plus the owner panel: the saved owner-only
command list, `/botowner` staying guarded, and a bot owner reaching `/admin`
with no `ADMIN_USER_IDS` configured.

`check:commands` runs all 54 registered slash commands against a mocked
interaction and asserts that every one replies, defers or edits, with no generic
failure message. It exercises the same `execute()` bodies the gateway runs, so it
answers "is the bot responding to its commands?" without a Discord token.

No Discord token is needed; the gateway client is replaced by a stub guild.
