#!/usr/bin/env node
/**
 * Apply the verification gate to a live server.
 *
 *   DISCORD_TOKEN=... node scripts/apply-verification-gate.js <guildId> [--dry-run] [--skip-backfill]
 *
 * `--dry-run` prints how every category and channel would be classified and
 * changes nothing. Without it the same idempotent setup that `/verify setup`
 * runs is applied: roles, the verification channel/message, every category and
 * channel, then the Verified role for members who are already in the server.
 *
 * The token is read from the environment only — never pass it as an argument
 * or commit it.
 */
import { Client, ChannelType, GatewayIntentBits } from 'discord.js';
import { openDatabase } from '../src/lib/db.js';
import {
  applyVerificationGate, everyoneCanView, gateStatus,
} from '../src/lib/verification.js';

const GATE_TYPES = new Set([
  ChannelType.GuildText,
  ChannelType.GuildVoice,
  ChannelType.GuildAnnouncement,
  ChannelType.GuildStageVoice,
  ChannelType.GuildForum,
]);

const guildId = process.argv[2];
const dryRun = process.argv.includes('--dry-run');
const token = process.env.DISCORD_TOKEN;
if (!guildId || !/^\d{17,20}$/.test(guildId)) {
  console.error('usage: DISCORD_TOKEN=... node scripts/apply-verification-gate.js <guildId> [--dry-run]');
  process.exit(1);
}
if (!token) {
  console.error('DISCORD_TOKEN is required');
  process.exit(1);
}

const log = (...args) => console.log(new Date().toISOString(), ...args);
openDatabase(':memory:');

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
await client.login(token);
const guild = await client.guilds.fetch(guildId).then((guild) => guild.fetch());
await guild.roles.fetch();
await guild.channels.fetch();
log(`guild ${guild.name}: ${guild.channels.cache.size} channels, ${guild.roles.cache.size} roles`);

const status = gateStatus(guild);
log('gate:', JSON.stringify({ active: status.active, verified: status.verified?.name || null, unverified: status.unverified?.name || null }));

if (dryRun) {
  const categories = [...guild.channels.cache.values()].filter((channel) => channel.type === ChannelType.GuildCategory);
  const channels = [...guild.channels.cache.values()].filter((channel) => GATE_TYPES.has(channel.type));
  const publicMap = new Map();
  for (const category of categories) publicMap.set(category.id, everyoneCanView(category));
  for (const target of channels) {
    const own = target.permissionOverwrites.cache.get(guild.roles.everyone.id);
    if (own?.allow.has(1024n)) publicMap.set(target.id, true);
    else if (own?.deny.has(1024n)) publicMap.set(target.id, false);
    else if (target.parentId && publicMap.has(target.parentId)) publicMap.set(target.id, publicMap.get(target.parentId));
    else publicMap.set(target.id, everyoneCanView(target));
  }
  let publicCount = 0;
  let privateCount = 0;
  for (const target of [...categories, ...channels]) {
    const visible = publicMap.get(target.id) !== false;
    if (visible) publicCount += 1;
    else privateCount += 1;
    log(`  ${visible ? 'PUBLIC ' : 'PRIVATE'} ${target.type === ChannelType.GuildCategory ? 'category' : 'channel '} ${target.name}`);
  }
  log(`plan: ${categories.length} categories, ${channels.length} channels (${publicCount} public, ${privateCount} private)`);
  await client.destroy();
  process.exit(0);
}

const report = await applyVerificationGate(guild, {
  backfill: !process.argv.includes('--skip-backfill'),
  onProgress: ({ stage, done, total, report: current }) => {
    if (stage === 'categories' || stage === 'channels') log(`${stage} ${done}/${total}`);
    if (stage === 'members') log(`members ${done}/${total} (verified ${current.members.added})`);
  },
});
log('report', JSON.stringify(report, null, 2));
await client.destroy();
process.exit(report.categories.failed + report.channels.failed ? 2 : 0);
