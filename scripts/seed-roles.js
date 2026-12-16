/**
 * Ensure the Membermax 2 role set exists.
 *
 * Runs from the container command before the bot starts, logs the current
 * roles, and creates only the roles that are missing. Safe to run on every
 * boot because roles are matched by exact name.
 */
import { Client, GatewayIntentBits } from 'discord.js';
import { config } from '../src/lib/config.js';

const guildId = '1571249248761028638';

// Listed top to bottom, the same order as the reference image.
const TARGET_ROLES = [
  { name: 'Bot Owner', color: '#99AAB5' },
  { name: '♦️ • Ruby', color: '#ED4245' },
  { name: '🍀 • Emerald', color: '#2ECC71' },
  { name: '💎 • Diamond', color: '#00B0F4' },
  { name: 'Server Booster', color: '#EB459E' },
  { name: '👑 • Premium', color: '#9B59B6' },
  { name: '🥇 • Gold', color: '#F1C40F' },
  { name: '🥉 • Bronze', color: '#CD7F32' },
  { name: '!! Members .?~.', color: '#3498DB' },
];

const log = (message) => console.log(`[bot:seed-roles] ${message}`);

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

try {
  await client.login(config.token);
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  if (!guild) {
    log(`bot is not a member of guild ${guildId}; skipped role setup`);
  } else {
    const roles = await guild.roles.fetch();
    log(`guild "${guild.name}" has ${roles.size} role(s): ${[...roles.values()].map((role) => role.name).join(' | ')}`);

    const me = guild.members.me || await guild.members.fetch(client.user.id).catch(() => null);
    if (!me) {
      log('could not resolve the bot member in the guild');
    } else {
      log(`bot top role: ${me.roles.highest?.name || 'none'} (position ${me.roles.highest?.position ?? 'none'})`);
      if (!me.permissions.has('ManageRoles')) log('bot is missing ManageRoles permission');
    }

    // Create from the bottom up so new roles stack in the same order as the image.
    for (const spec of [...TARGET_ROLES].reverse()) {
      const existing = [...roles.values()].find((role) => role.name === spec.name);
      if (existing) {
        log(`exists: ${spec.name} (${existing.id}) color=#${existing.color.toString(16).padStart(6, '0')}`);
        continue;
      }
      try {
        const role = await guild.roles.create({
          name: spec.name,
          colors: { primaryColor: spec.color },
          permissions: [],
          hoist: false,
          mentionable: false,
          reason: 'Create the Membermax 2 role set from the requested image',
        });
        roles.set(role.id, role);
        log(`created: ${spec.name} (${role.id}) color=${spec.color}`);
      } catch (error) {
        log(`failed to create ${spec.name}: ${error?.message || error}`);
      }
    }

    const finalRoles = await guild.roles.fetch();
    log(`final role count: ${finalRoles.size}`);
  }
} catch (error) {
  log(`role setup failed: ${error?.message || error}`);
} finally {
  await client.destroy().catch(() => {});
}
