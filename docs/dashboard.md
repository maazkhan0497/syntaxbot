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
| Admin (`/admin`) | Operator only: mint premium keys, list and manage bot owners, instance totals |

The current tab is highlighted, and every page links to the others.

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
```

36 checks against a live Express server and an in-memory database: every page is
fetched signed-in, every POST is exercised with a valid CSRF token, and the
assertions read back the stored rows. It also covers refusals — foreign channels
and roles, an invalid time zone, enabling leaderboards without a channel,
deletions without the confirmation word, POSTs without a token, and signed-out
access to a module page.

No Discord token is needed; the gateway client is replaced by a stub guild.
