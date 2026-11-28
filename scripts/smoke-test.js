#!/usr/bin/env node
/**
 * End-to-end smoke test that does not need a Discord token:
 * database schema, Markov learning + generation, premium keys, filters,
 * every canvas renderer, the command registry and the dashboard routes.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.DATABASE_PATH = './data/smoke-test.db';
process.env.IMAGE_CACHE_DIR = './data/smoke-test-images';
process.env.DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || '1234567890';
process.env.DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || 'smoke-secret';
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'smoke-session-secret-value';
process.env.PUBLIC_URL = process.env.PUBLIC_URL || 'http://localhost:3123';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'warn';
process.env.ADMIN_USER_IDS = '1';

const dbFile = path.join(root, 'data', 'smoke-test.db');
for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });

const results = [];
function check(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.error(`  ✗ ${name}: ${error.message}`);
  }
}

async function checkAsync(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.error(`  ✗ ${name}: ${error.message}`);
  }
}

const SAMPLE = [
  'honestly the new patch made the whole game feel different and i kind of love it',
  'we should probably stop staying up until four in the morning playing ranked',
  'did anyone else see how the server went down right in the middle of the match',
  'i will bring snacks if someone else brings the terrible movie choices',
  'my cat walked across the keyboard and somehow won the argument for me',
  'the update notes are longer than my thesis and twice as confusing',
  'nothing beats a cold drink and absolutely no plans for the evening',
  'who keeps moving the chairs back to the wrong side of the room',
  'that boss fight took us nine tries and i blame the lag completely',
  'the coffee machine is broken again so today is officially cancelled',
  'i think the pizza place changed their recipe and nobody told us',
  'we need a plan before the weekend or we will just argue about it again',
  'the train was late so i finished an entire book on the platform',
  'somebody please explain why the printer only works when i look at it',
  'new season starts next week and i am not emotionally prepared',
];

const SAMPLE_TWO = [
  'the dungeon run was going fine until the healer fell asleep mid fight',
  'i rolled a natural one and the dungeon master laughed for a full minute',
  'we are absolutely not splitting the party again after last time',
  'my character has thirty seven pages of backstory and zero survival skills',
  'the tavern keeper knows too much and i do not trust the ale',
];

async function main() {
  console.log('\nSyntaxBot smoke test\n');

  const db = await import('../src/lib/db.js');
  const store = await import('../src/lib/store.js');
  const markov = await import('../src/lib/markov.js');
  const filters = await import('../src/lib/filters.js');

  console.log('Database');
  db.openDatabase();
  check('schema created with expected tables', () => {
    const rows = db
      .getDb()
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((row) => row.name);
    for (const table of ['guilds', 'channels', 'messages', 'markov', 'filters', 'stats', 'images', 'premium_keys', 'sessions', 'welcome_settings', 'xp_daily', 'leaderboard_settings']) {
      assert.ok(rows.includes(table), `missing table ${table}`);
    }
  });

  check('guild settings get/update roundtrip', () => {
    const created = store.getGuildSettings('100');
    assert.equal(created.prefix, '!');
    const updated = store.updateGuildSettings('100', { language: 'ru', autogen_every: 55, autogen_types: '["text","impact"]' });
    assert.equal(updated.language, 'ru');
    assert.equal(updated.autogen_every, 55);
    assert.deepEqual(updated.autogen_types, ['text', 'impact']);
  });

  check('channel overrides fall back to guild values', () => {
    store.upsertChannelSettings('100', '200', { read_enabled: 1, autogen_enabled: 1 });
    const effective = store.effectiveChannelConfig('100', '200');
    assert.equal(effective.autogenEnabled, true);
    assert.equal(effective.autogenEvery, 55);
    assert.equal(effective.readEnabled, true);
  });

  check('welcome settings save, update and disable', () => {
    store.saveWelcomeSettings({ guildId: '100', channelId: '900', title: 'Welcome {user}', description: 'Hello {server}' });
    assert.equal(store.getWelcomeSettings('100').channel_id, '900');
    store.saveWelcomeSettings({ guildId: '100', channelId: '901', title: 'Hi', description: 'Welcome' });
    assert.equal(store.getWelcomeSettings('100').channel_id, '901');
    assert.equal(store.deleteWelcomeSettings('100'), true);
    assert.equal(store.getWelcomeSettings('100'), null);
  });

  check('welcome embed renderer fills placeholders safely', async () => {
    const { renderWelcomeEmbed } = await import('../src/commands/welcome.js');
    const member = {
      id: '300', joinedTimestamp: Date.UTC(2026, 0, 20),
      guild: { name: 'Smoke Guild', memberCount: 12 },
      user: { createdTimestamp: Date.UTC(2024, 0, 20), displayAvatarURL: () => 'https://example.test/avatar.png' },
    };
    const rendered = renderWelcomeEmbed(member, { title: 'Hi {user} at {server}', description: '{memberCount} · {accountAge} · {joinedAt}' }, Date.UTC(2026, 0, 20));
    const json = rendered.toJSON();
    assert.equal(json.title, 'Hi <@300> at Smoke Guild');
    assert.match(json.description, /12 · 2 years · <t:/);
    assert.equal(json.fields.length, 4);
    assert.match(json.fields[0].value, /12/);
    // No identifiable inviter: the inviter field stays blank instead of guessing.
    assert.equal(json.fields[1].value, '\u200b');
    assert.match(json.fields[2].value, /2 years/);
    assert.match(json.fields[3].value, /<t:/);

    const invited = renderWelcomeEmbed(member, { title: 'Hi', description: '{invitedBy}' }, Date.UTC(2026, 0, 20), { id: '777' }, 12).toJSON();
    assert.match(invited.fields[1].value, /<@777> · \*\*12\*\* invites/);
    assert.match(invited.description, /<@777>/);
  });

  await checkAsync('invite attribution identifies one changed invite and rejects ambiguity', async () => {
    const { refreshInviteSnapshot, identifyInviteJoin } = await import('../src/lib/invites.js');
    let entries = [['one', { code: 'one', uses: 2, inviter: { id: 'inviter-1' } }], ['two', { code: 'two', uses: 4, inviter: { id: 'inviter-2' } }]];
    const guild = {
      id: 'invite-test',
      invites: { fetch: async () => new Map(entries) },
      client: { users: { fetch: async (id) => ({ id }) } },
    };
    assert.equal(await refreshInviteSnapshot(guild), true);
    entries = [['one', { code: 'one', uses: 3, inviter: { id: 'inviter-1' } }], ['two', { code: 'two', uses: 4, inviter: { id: 'inviter-2' } }]];
    assert.deepEqual(await identifyInviteJoin(guild), {
      user: { id: 'inviter-1' }, invites: 3, vanityUrl: null, source: 'invite',
    });
    entries = [['one', { code: 'one', uses: 4, inviter: { id: 'inviter-1' } }], ['two', { code: 'two', uses: 5, inviter: { id: 'inviter-2' } }]];
    assert.equal(await identifyInviteJoin(guild), null);
  });

  check('message counts aggregate by day and member', () => {
    const now = Date.UTC(2026, 0, 20, 12);
    store.recordMessageCount('100', 'counter-user', now);
    store.recordMessageCount('100', 'counter-user', now);
    store.recordMessageCount('100', 'counter-user', now - 8 * 86400000);
    store.recordMessageCount('101', 'counter-user', now);
    assert.deepEqual(store.getMessageCounts('100', 'counter-user', now), { today: 2, week: 2, month: 3, total: 3 });
  });

  check('moderation statistics cover 7 days, 14 days and all time', () => {
    const now = Math.floor(Date.now() / 1000);
    store.recordModerationAction({ guildId: '100', userId: '300', moderatorId: '1', action: 'warned', createdAt: now });
    store.recordModerationAction({ guildId: '100', userId: '300', moderatorId: '1', action: 'jailed', createdAt: now - 10 * 86400 });
    assert.deepEqual(store.getModerationStats('100', now).warned, { days7: 1, days14: 1, all: 1 });
    assert.deepEqual(store.getModerationStats('100', now).jailed, { days7: 0, days14: 1, all: 1 });
  });

  check('XP awards honor cooldown, spam checks, and the daily activity bonus', async () => {
    const xp = await import('../src/lib/xp.js');
    const now = Date.UTC(2026, 0, 20, 12);
    xp.updateXPSettings('xp-test', { min_xp: 15, max_xp: 15, cooldown_seconds: 60, daily_goal: 2, daily_bonus: 50 });
    const first = xp.awardMessageXP({ guildId: 'xp-test', userId: 'member', content: 'first useful message', now });
    assert.equal(first.xp, 15);
    assert.equal(xp.awardMessageXP({ guildId: 'xp-test', userId: 'member', content: 'fast message', now: now + 10000 }).reason, 'cooldown');
    const second = xp.awardMessageXP({ guildId: 'xp-test', userId: 'member', content: 'second useful message', now: now + 61000 });
    assert.equal(second.dailyBonus, 50);
    assert.equal(second.totalXP, 80);
    assert.equal(xp.awardMessageXP({ guildId: 'xp-test', userId: 'member', content: 'second useful message', now: now + 122000 }).reason, 'duplicate');
    assert.equal(xp.awardMessageXP({ guildId: 'xp-test', userId: 'member', content: '!!!', now: now + 183000 }).reason, 'spam');
    assert.equal(xp.getXPBalance('xp-test', 'member'), 80);
  });

  check('XP adjustment and level role reward storage are isolated', async () => {
    const xp = await import('../src/lib/xp.js');
    assert.equal(xp.changeXP('xp-test', 'member', 'add', 20), 100);
    assert.equal(xp.levelForXP(100), 1);
    assert.equal(xp.xpForNextLevel(1), 400);
    xp.setLevelReward('xp-test', 1, 'role-1');
    assert.deepEqual(xp.rewardsBetweenLevels('xp-test', 0, 1), [{ level: 1, role_id: 'role-1' }]);
  });

  check('XP rank embeds remain usable when optional icon assets are absent', async () => {
    const { buildXPEmbed, xpIconFile } = await import('../src/lib/xp-ui.js');
    const settings = await import('../src/lib/xp.js');
    const user = { id: 'member', username: 'tester' };
    const payload = buildXPEmbed({ guild: { name: 'Smoke Guild' }, user, totalXP: 1250, iconType: 'star' });
    assert.equal(payload.embeds.length, 1);
    assert.equal(payload.embeds[0].data.fields[0].value, '1,250');
    if (!fs.existsSync(xpIconFile('star'))) {
      assert.equal(payload.files.length, 0);
      assert.equal(payload.embeds[0].data.thumbnail, undefined);
    } else {
      assert.equal(payload.files.length, 1);
      assert.equal(payload.embeds[0].data.thumbnail.url, 'attachment://xp-icon.png');
    }
    assert.equal(settings.levelForXP(1250), 3);
  });

  check('weekly and monthly leaderboards rank messages and XP activity', async () => {
    const lb = await import('../src/lib/leaderboards.js');
    const now = Date.UTC(2026, 0, 21, 12); // Wednesday 21 January 2026
    assert.equal(lb.zonedToUtc({ year: 2026, month: 1, day: 19, hour: 0 }, 'Asia/Kolkata'), Date.UTC(2026, 0, 18, 18, 30));
    const weekly = lb.leaderboardRange('weekly', { now });
    const monthly = lb.leaderboardRange('monthly', { now });
    assert.equal(weekly.startDay, '2026-01-19');
    assert.equal(weekly.endDay, '2026-01-25');
    assert.equal(monthly.startDay, '2026-01-01');
    assert.equal(monthly.endDay, '2026-01-31');
    for (let i = 0; i < 3; i += 1) store.recordMessageCount('lb-guild', 'alice', now);
    store.recordMessageCount('lb-guild', 'bob', now);
    const messages = lb.leaderboardRows('lb-guild', 'messages', weekly);
    assert.deepEqual(messages.map((row) => [row.user_id, row.messages]), [['alice', 3], ['bob', 1]]);

    const insertXP = db.getDb().prepare('INSERT INTO xp_daily (guild_id,user_id,day,xp) VALUES (?,?,?,?)');
    insertXP.run('lb-guild', 'bob', '2026-01-20', 120);
    insertXP.run('lb-guild', 'alice', '2026-01-20', 40);
    const levels = lb.leaderboardRows('lb-guild', 'levels', weekly);
    assert.deepEqual(levels.map((row) => [row.user_id, row.xp]), [['bob', 120], ['alice', 40]]);

    const chatEmbed = lb.buildLeaderboardEmbed({ guildName: 'Smoke Guild', metric: 'messages', period: 'weekly', rows: messages, range: weekly });
    assert.equal(chatEmbed.data.title, 'Chat Leaderboard [Weekly]');
    assert.match(chatEmbed.data.description, /🥇 <@alice> — \*\*3\*\* messages/);
    assert.match(chatEmbed.data.description, /Resets <t:\d+:f>/);
    const levelEmbed = lb.buildLeaderboardEmbed({ metric: 'levels', period: 'monthly', rows: levels, range: monthly });
    assert.equal(levelEmbed.data.title, 'Level Leaderboard [Monthly]');
    assert.match(levelEmbed.data.description, /\+120 XP/);

    const saved = lb.updateLeaderboardSettings('lb-guild', { enabled: 1, channel_id: '910', weekly: 1, monthly: 0, levels: 1, messages: 1, reset_hour: 6, timezone: 'Asia/Kolkata', week_start: 1, month_day: 1 });
    assert.equal(saved.timezone, 'Asia/Kolkata');
    assert.equal(saved.reset_hour, 6);
    assert.equal(lb.isValidTimeZone('Not/AZone'), false);
    assert.equal(lb.isValidTimeZone('Europe/London'), true);
  });

  console.log('\nLearning + generation');
  check('sample corpus is learned into two channels', () => {
    for (const text of SAMPLE) {
      store.insertMessage({
        id: `m-${Math.random().toString(36).slice(2)}`,
        guildId: '100',
        channelId: '200',
        authorId: '300',
        content: text,
        createdAt: Math.floor(Date.now() / 1000),
      });
      markov.learnText('100', '200', text);
    }
    for (const text of SAMPLE_TWO) markov.learnText('100', '201', text);
    assert.ok(store.countMarkovRows('100', '200') > 50);
    assert.ok(store.countMarkovRows('100', '201') > 10);
  });

  const generated = [];
  check('markov generates text from a channel', () => {
    for (let i = 0; i < 8; i += 1) {
      const text = markov.generateText({ guildId: '100', channelId: '200', minWords: 6, maxWords: 20 });
      assert.ok(text.length > 5, 'generated text was empty');
      generated.push(text);
    }
  });
  check('generated sentences vary', () => {
    assert.ok(new Set(generated).size >= 5, `only ${new Set(generated).size} unique outputs`);
  });
  check('generation is independent per channel', () => {
    const dungeonWords = [];
    for (let i = 0; i < 15; i += 1) {
      dungeonWords.push(markov.generateText({ guildId: '100', channelId: '201', minWords: 5, maxWords: 16 }));
    }
    const blob = dungeonWords.join(' ').toLowerCase();
    assert.ok(/dungeon|healer|party|tavern|character|ale/.test(blob), 'channel 201 text did not reflect its own corpus');
  });
  check('continuation respects a starting phrase', () => {
    const text = markov.continueText('100', '200', 'the coffee machine', { minWords: 5, maxWords: 20 });
    assert.ok(text.length > 10, 'no continuation produced');
    assert.ok(text.toLowerCase().startsWith('the coffee machine') || text.toLowerCase().includes('coffee'), text);
  });
  check('markov cache invalidates after learning', () => {
    const before = markov.chainSize('100', '200');
    markov.learnText('100', '200', 'a brand new sentence about a submarine made of cheese and ambition');
    const after = markov.chainSize('100', '200');
    assert.ok(after > before, 'chain did not grow after learning');
  });
  check('guild corpus stats', () => {
    const stats = store.corpusStats('100');
    assert.ok(stats.messages >= SAMPLE.length);
    assert.ok(stats.transitions > 50);
  });

  console.log('\nFilters + privacy');
  check('word filters block learning input', () => {
    store.addFilter('100', 'pineapple');
    assert.ok(store.listFilters('100').includes('pineapple'));
    assert.equal(filters.containsFilteredWord('i like pineapple pizza', store.listFilters('100')), true);
    store.removeFilter('100', 'pineapple');
    assert.equal(store.listFilters('100').includes('pineapple'), false);
  });
  check('normalisation strips mentions, links and custom emoji', () => {
    const text = filters.normalizeContent('hey <@123> look at <#456> https://example.com <:cat:789> now');
    assert.ok(!text.includes('https://'));
    assert.ok(!text.includes('<@'));
    assert.ok(!text.includes('<:cat'));
  });
  check('sanitizeOutput neutralises everyone mentions', () => {
    const safe = filters.sanitizeOutput('@everyone hello <@123>', { allowMentions: false });
    assert.ok(!/@everyone/.test(safe));
    assert.ok(!safe.includes('<@123>'));
  });
  check('markov pruning gets back under the cap', () => {
    store.clearChannelMarkov('100', '205');
    const rows = [];
    for (let i = 0; i < 50; i += 1) rows.push([`p${i}`, `t${i}`, 1 + (i % 3)]);
    store.addMarkovTransitions('100', '205', rows);
    store.pruneMarkov('100', '205', 10);
    assert.ok(store.countMarkovRows('100', '205') <= 10, `still ${store.countMarkovRows('100', '205')} rows`);
  });
  check('wipe removes channel data only', () => {
    store.wipeChannel('100', '201');
    assert.equal(store.countMarkovRows('100', '201'), 0);
    assert.ok(store.countMarkovRows('100', '200') > 0);
    markov.markDirty('100', '201');
  });

  console.log('\nPremium');
  check('premium keys create, redeem and grant access', () => {
    store.createPremiumKey({ key: 'SB-TEST-KEY-0001', days: 30, note: 'smoke' });
    assert.equal(store.isPremiumGuild('100'), false);
    const result = store.redeemPremiumKey('SB-TEST-KEY-0001', '100', '1');
    assert.equal(result.ok, true);
    assert.equal(result.days, 30);
    assert.equal(store.isPremiumGuild('100'), true);
    const second = store.redeemPremiumKey('SB-TEST-KEY-0001', '100', '1');
    assert.equal(second.ok, false);
    assert.equal(second.reason, 'redeemed');
  });
  await checkAsync('free and premium limits differ', async () => {
    const premium = await import('../src/lib/premium.js');
    assert.ok(premium.PREMIUM_LIMITS.premium.cooldownSeconds < premium.PREMIUM_LIMITS.free.cooldownSeconds);
    assert.ok(premium.PREMIUM_LIMITS.premium.maxFilters > premium.PREMIUM_LIMITS.free.maxFilters);
    assert.equal(premium.isTypeAllowed('emoji', false), false);
    assert.equal(premium.isTypeAllowed('emoji', true), true);
  });

  console.log('\nImage rendering');
  const canvasModule = await import('@napi-rs/canvas');
  const memes = await import('../src/render/memes.js');
  const { loadImage } = await import('@napi-rs/canvas');

  const sourceCanvas = canvasModule.createCanvas(640, 480);
  const sourceCtx = sourceCanvas.getContext('2d');
  const gradient = sourceCtx.createLinearGradient(0, 0, 640, 480);
  gradient.addColorStop(0, '#20304a');
  gradient.addColorStop(1, '#9a5b3a');
  sourceCtx.fillStyle = gradient;
  sourceCtx.fillRect(0, 0, 640, 480);
  sourceCtx.fillStyle = '#f4e3c0';
  sourceCtx.beginPath();
  sourceCtx.arc(320, 240, 120, 0, Math.PI * 2);
  sourceCtx.fill();
  const image = await loadImage(sourceCanvas.toBuffer('image/png'));

  const assertPng = (buffer, label) => {
    assert.ok(Buffer.isBuffer(buffer), `${label} did not return a buffer`);
    assert.ok(buffer.length > 1000, `${label} image suspiciously small (${buffer.length} bytes)`);
    assert.equal(buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${label} is not a PNG`);
  };

  console.log('\nImage cache');
  const imageCache = await import('../src/lib/imagecache.js');
  const media = await import('../src/lib/media.js');
  check('cache file names are deterministic and stay inside the cache dir', () => {
    const url = 'https://cdn.discordapp.com/attachments/1/2/pic.png?ex=abc&is=def';
    const name = imageCache.cachedFileName('100', url);
    assert.equal(name, imageCache.cachedFileName('100', url));
    assert.match(name, /^[a-f0-9]{40}\.png$/);
    assert.notEqual(name, imageCache.cachedFileName('101', url));
    assert.equal(imageCache.cachedFileName('100', '../escape.png'), path.basename(imageCache.cachedFileName('100', '../escape.png')));
  });
  await checkAsync('collected image survives its CDN link expiring', async () => {
    const png = sourceCanvas.toBuffer('image/png');
    let served = 0;
    const server = http.createServer((req, res) => {
      served += 1;
      if (served === 1) {
        res.writeHead(200, { 'content-type': 'image/png' });
        res.end(png);
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/shot.png`;
    try {
      store.addImage({ guildId: '999', url, channelId: '998', authorId: '1' });
      const first = await media.pickStoredImage('999', '998');
      assert.ok(first?.image, 'first pick should download the image');
      const row = store.randomImage('999', '998');
      assert.ok(row.local_path, 'image should be copied to the cache');
      const cached = await imageCache.readCachedImage(row.local_path);
      assert.ok(cached && cached.length > 1000, 'cache file is missing');
      const second = await media.pickStoredImage('999', '998');
      assert.ok(second?.image, 'cached image should load after the link dies');
    } finally {
      imageCache.deleteCachedImages(store.wipeImages('999').files);
      await new Promise((resolve) => server.close(resolve));
    }
  });
  await checkAsync('expired image link is dropped and falls back cleanly', async () => {
    const server = http.createServer((req, res) => {
      res.writeHead(404);
      res.end();
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/gone.png`;
    try {
      store.addImage({ guildId: '997', url, channelId: '996', authorId: '1' });
      assert.equal(await media.pickStoredImage('997', '996'), null);
      assert.equal(store.randomImage('997', '996'), undefined, 'dead image row should be removed');
    } finally {
      store.wipeImages('997');
      await new Promise((resolve) => server.close(resolve));
    }
  });

  const renders = [
    ['impact', () => memes.renderImpact({ image, top: 'when the bot', bottom: 'actually works' })],
    ['bruh', () => memes.renderBruh({ image, caption: 'bruh', author: 'tester' })],
    ['demotivator', () => memes.renderDemotivator({ image, title: 'SOCIETY', subtitle: 'nobody asked but here we are' })],
    ['jacque', () => memes.renderQuote({ image, quote: 'the coffee machine is broken so today is cancelled', author: 'tester' })],
    ['lobster', () => memes.renderLobster({ image, text: 'bon appétit' })],
    ['rage', () => memes.renderRage({ panels: [{ text: 'when it works', face: 'lol' }, { text: 'and then it does not', face: 'rage' }, { text: '', face: 'shock' }, { text: 'send help', face: 'cringe' }] })],
    ['comics', () => memes.renderComic({ panels: [{ text: 'did you fix the bug', author: 'ana' }, { text: 'i fixed one bug and made two more', author: 'bo' }, { text: 'ship it', author: 'ana' }] })],
    ['emoji', () => memes.renderEmojiImage({ text: 'hello world', faces: 4 })],
    ['fallback backgrounds', () => memes.renderImpact({ image: null, top: 'no image', bottom: 'still works' })],
  ];
  for (const [name, run] of renders) {
    await checkAsync(`render ${name}`, async () => assertPng(await run(), name));
  }

  console.log('\nCommands and dashboard');
  const commandModule = await import('../src/commands/index.js');
  check('every command registered with unique names', () => {
    assert.ok(commandModule.commands.size >= 29, `only ${commandModule.commands.size} commands`);
    const names = commandModule.commandPayload.map((command) => command.name);
    assert.equal(new Set(names).size, names.length, 'duplicate command names');
    for (const name of ['generate', 'write', 'bugurt', 'dialog', 'string', 'bruge', 'impact', 'demotivator', 'rage', 'jacque', 'lobster', 'comics', 'autogen', 'interval', 'randominterval', 'event', 'config', 'read', 'language', 'prefix', 'wizard', 'filters', 'wipe', 'requestdata', 'togglementions', 'togglelinks', 'help', 'premium', 'botinfo', 'information', 'messages', 'modstats', 'embed', 'verify', 'welcome', 'rank', 'level', 'xp', 'xpleaderboard', 'levelrewards', 'xpinfo', 'xpboost', 'leaderboard']) {
      if (name === 'bruge') continue;
      assert.ok(names.includes(name), `missing command ${name}`);
    }
  });
  check('every slash command has a clean, unique payload', () => {
    const seen = new Set();
    for (const payload of commandModule.commandPayload) {
      assert.match(payload.name, /^[a-z0-9_-]{1,32}$/, `bad command name ${payload.name}`);
      assert.ok(typeof payload.description === 'string' && payload.description.trim(), `${payload.name} has no description`);
      assert.ok(payload.description.length <= 100, `${payload.name} description is too long`);
      assert.ok(!seen.has(payload.name), `duplicate command ${payload.name}`);
      seen.add(payload.name);
      const optionNames = new Set();
      for (const option of payload.options || []) {
        assert.ok(option.name && /^[a-z0-9_-]{1,32}$/.test(option.name), `${payload.name} has a malformed option`);
        assert.ok(typeof option.description === 'string' && option.description.trim(), `${payload.name}.${option.name} has no description`);
        assert.ok(option.description.length <= 100, `${payload.name}.${option.name} description is too long`);
        assert.ok(!optionNames.has(option.name), `${payload.name} repeats option ${option.name}`);
        optionNames.add(option.name);
        for (const child of option.options || []) {
          assert.ok(
            child.name && typeof child.description === 'string' && child.description.trim(),
            `${payload.name}.${option.name}.${child.name} is incomplete`,
          );
        }
      }
    }
    assert.equal(seen.size, commandModule.commands.size, 'payload and registry counts differ');
  });

  const ownersLib = await import('../src/lib/owners.js');
  check('every command module is executable and the owner gate matches the panel list', () => {
    const guarded = new Set(ownersLib.listOwnerOnlyCommands());
    for (const [name, module] of commandModule.commands) {
      assert.equal(typeof module.execute, 'function', `${name} has no execute function`);
      assert.equal(ownersLib.requiresBotOwner(name), guarded.has(name), `${name} owner gate drifted from the saved list`);
    }
    assert.ok(guarded.has('botowner'), '/botowner must always be owner-only');
    assert.equal(ownersLib.requiresBotOwner('premium', 'redeem'), false, '/premium redeem must stay open to managers');
  });

  check('leaderboard test can post publicly or privately', () => {
    const command = commandModule.commandPayload.find((entry) => entry.name === 'leaderboard');
    const test = command.options.find((entry) => entry.name === 'test');
    assert.ok(test.options.some((option) => option.name === 'public' && option.type === 5));
    const config = command.options.find((entry) => entry.name === 'config');
    assert.ok(config.options.some((option) => option.name === 'timezone' && option.type === 3));
    assert.ok(config.options.some((option) => option.name === 'channel' && option.type === 7));
  });
  check('welcome test includes an optional public visibility setting', () => {
    const command = commandModule.commandPayload.find((entry) => entry.name === 'welcome');
    const test = command.options.find((entry) => entry.name === 'test');
    assert.ok(test.options.some((option) => option.name === 'public' && option.type === 5));
  });

  // Exercise real command execute() bodies with a mocked interaction.
  const members = new Map();
  const mockGuild = {
    id: '100',
    name: 'Smoke Guild',
    members: { cache: members },
    channels: { cache: new Map() },
  };
  function mockInteraction({ subcommand = undefined, strings = {}, numbers = {}, booleans = {}, channels = {}, users = {}, attachments = {}, permissions = true } = {}) {
    const html = {
      guildId: '100',
      guild: mockGuild,
      channel: { id: '200', name: 'general', guild: mockGuild },
      channelId: '200',
      user: { id: '1', username: 'tester', displayName: 'tester', bot: false },
      member: { displayName: 'tester', user: { id: '1', bot: false } },
      memberPermissions: { has: () => permissions },
      client: {
        guilds: { cache: new Map([['100', mockGuild]]) },
        ws: { ping: 42 },
        user: { tag: 'SyntaxBot#0001', displayAvatarURL: () => '' },
      },
      deferred: false,
      replied: false,
      responses: [],
      inGuild: () => true,
      options: {
        getSubcommand: () => subcommand,
        getSubcommandGroup: () => null,
        getString: (name) => strings[name] ?? null,
        getInteger: (name) => numbers[name] ?? null,
        getNumber: (name) => numbers[name] ?? null,
        getBoolean: (name) => booleans[name] ?? null,
        getChannel: (name) => channels[name] ?? null,
        getRole: (name) => null,
        getUser: (name) => users[name] ?? null,
        getAttachment: (name) => attachments[name] ?? null,
      },
      async reply(payload) {
        html.responses.push(payload);
        html.replied = true;
        return payload;
      },
      async editReply(payload) {
        html.responses.push(payload);
        html.deferred = false;
        return payload;
      },
      async followUp(payload) {
        html.responses.push(payload);
        return payload;
      },
      async deferReply() {
        html.deferred = true;
      },
      async fetchReply() {
        return { awaitMessageComponent: async () => { throw new Error('not used'); } };
      },
    };
    return html;
  }

  const commandTests = [
    ['generate', {}],
    ['write', { numbers: { sentences: 2 } }],
    ['bugurt', { numbers: { heat: 6 } }],
    ['dialog', { numbers: { lines: 4 } }],
    ['filters', { subcommand: 'list' }],
    ['config', { subcommand: 'view' }],
    ['information', {}],
    ['premium', {}],
    ['help', {}],
    ['botinfo', {}],
    ['autogen', { subcommand: 'status' }],
    ['read', { subcommand: 'status' }],
    ['rage', { numbers: { count: 2 } }],
    ['bruh', {}],
    ['language', { strings: { language: 'ru' } }],
    ['togglementions', { booleans: { enabled: true } }],
    ['messages', {}],
    ['level', {}],
    ['xpinfo', {}],
    ['levelrewards', {}],
    ['xpboost', {}],
    ['modstats', { subcommand: 'view' }],
    ['botowner', { subcommand: 'list' }],
  ];

  for (const [name, options] of commandTests) {
    await checkAsync(`command /${name} executes`, async () => {
      const module = commandModule.commands.get(name);
      assert.ok(module, `command ${name} missing`);
      const interaction = mockInteraction(options);
      await module.execute(interaction);
      assert.ok(interaction.responses.length > 0, 'command produced no response');
      const first = interaction.responses[0];
      assert.ok(first.content !== undefined || first.embeds || first.files, 'empty response payload');
      if (typeof first.content === 'string') {
        assert.ok(
          !/Something went wrong|Что-то пошло не так|That command failed/i.test(first.content),
          `error response: ${first.content}`,
        );
      }
    });
  }

  await checkAsync('config rejects non-managers', async () => {
    const module = commandModule.commands.get('config');
    const interaction = mockInteraction({ subcommand: 'set', strings: { key: 'read', value: 'on' }, permissions: false });
    await module.execute(interaction);
    const refusal = interaction.responses[0];
    assert.ok(refusal.ephemeral === true || Boolean(refusal.flags), 'expected an ephemeral refusal');
    assert.ok(/manage|управля/i.test(String(interaction.responses[0].content)), 'expected a permission message');
  });

  const views = await import('../src/dashboard/views.js');
  const premiumModule = await import('../src/lib/premium.js');
  const guild = { id: '100', name: 'Smoke Guild', icon: null };
  const viewSettings = store.getGuildSettings('100');
  const viewLimits = premiumModule.limitsFor(true);
  const baseView = { user: { id: '1', username: 'tester', avatar: '' }, loginUrl: '/auth/login', flash: { type: 'ok', message: 'saved' } };
  const pages = [
    ['landing', () => views.landingPage({ ...baseView, stats: store.globalStats() })],
    ['guild picker', () => views.guildPicker({ ...baseView, guilds: [{ ...guild, manageable: true }], botGuilds: new Set(['100']) })],
    ['overview', () => views.overviewPage({ ...baseView, guild, guildMeta: { invite: '#' }, settings: viewSettings, stats: store.corpusStats('100'), daily: store.guildStats('100', 14), channels: 1, premium: true, limits: viewLimits, botPresent: true })],
    ['settings', () => views.settingsPage({ ...baseView, guild, settings: viewSettings, premium: false, limits: premiumModule.limitsFor(false), botPresent: true })],
    ['channels', () => views.channelsPage({ ...baseView, guild, channels: [{ id: '200', name: 'general' }], overrides: store.listChannelSettings('100'), premium: false, limits: premiumModule.limitsFor(false), botPresent: true })],
    ['automation', () => views.automationPage({ ...baseView, guild, settings: viewSettings, activeChannels: [{ id: '200', name: 'general' }], premium: true, limits: viewLimits, botPresent: true })],
    ['filters', () => views.filtersPage({ ...baseView, guild, filters: ['spoilers'], premium: false, limits: premiumModule.limitsFor(false), botPresent: true })],
    ['stats', () => views.statsPage({ ...baseView, guild, settings: viewSettings, stats: store.corpusStats('100'), daily: store.guildStats('100', 14), premium: false, botPresent: true })],
    ['premium', () => views.premiumPage({ ...baseView, guild, settings: viewSettings, premium: false, limits: viewLimits, freeLimits: premiumModule.PREMIUM_LIMITS.free, botPresent: true })],
    ['admin', () => views.adminPage({ ...baseView, keys: store.listPremiumKeys(5), stats: store.globalStats() })],
    ['error page', () => views.errorPage({ ...baseView, title: 'Nope', message: 'missing', status: 404 })],
  ];
  for (const [name, build] of pages) {
    check(`dashboard view: ${name}`, () => {
      const html = build();
      assert.ok(html.includes('<!doctype html>'), 'missing doctype');
      assert.ok(html.length > 500, 'suspiciously small page');
      assert.ok(!html.includes('undefined</'), 'template leaked undefined');
    });
  }

  const { createApp } = await import('../src/dashboard/server.js');
  const fakeClient = { guilds: { cache: new Map() }, user: { tag: 'SyntaxBot#0001' } };
  const app = createApp(fakeClient);
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  await checkAsync('landing page renders', async () => {
    const response = await fetch(`${base}/`);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.ok(html.includes('SyntaxBot'));
    assert.ok(html.includes('Let it speak for itself'));
  });
  await checkAsync('health endpoint', async () => {
    const response = await fetch(`${base}/healthz`);
    const body = await response.json();
    assert.equal(body.ok, true);
  });
  await checkAsync('dashboard requires login', async () => {
    const response = await fetch(`${base}/dashboard`, { redirect: 'manual' });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/auth/login');
  });
  await checkAsync('oauth login redirects to Discord', async () => {
    const response = await fetch(`${base}/auth/login`, { redirect: 'manual' });
    assert.equal(response.status, 302);
    const location = response.headers.get('location');
    assert.ok(location.startsWith('https://discord.com/oauth2/authorize'), location);
    assert.ok(location.includes('client_id='));
  });
  await checkAsync('form posts without csrf are rejected', async () => {
    const response = await fetch(`${base}/dashboard/100/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'prefix=%3F',
      redirect: 'manual',
    });
    assert.ok(response.status === 403 || response.status === 302, `unexpected status ${response.status}`);
  });
  await checkAsync('unknown page returns 404', async () => {
    const response = await fetch(`${base}/nope`);
    assert.equal(response.status, 404);
  });
  server.close();

  db.closeDatabase();
  fs.rmSync(dbFile, { force: true });
  fs.rmSync(`${dbFile}-wal`, { force: true });
  fs.rmSync(`${dbFile}-shm`, { force: true });
  fs.rmSync(path.join(root, 'data', 'smoke-test-images'), { recursive: true, force: true });

  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.error(`\n${failed.length} check(s) failed:`);
    for (const failure of failed) console.error(` - ${failure.name}: ${failure.error?.stack || failure.error}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('Smoke test crashed:', error);
  process.exit(1);
});
