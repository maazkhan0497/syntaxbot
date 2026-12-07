/**
 * /troll — one command for every speech lock plus /mock.
 *
 * The subcommands keep the exact option names the original modules read, so
 * their executes can be reused unchanged; folding five commands into one is
 * what keeps the global command list inside Discord's 100-command limit.
 */
import { slash, respond, safeExecute } from './util.js';
import { isBotOwner } from '../lib/owners.js';
import { execute as uwulock } from './uwulock.js';
import { execute as lisplock } from './lisplock.js';
import { execute as shakelock } from './shakelock.js';
import { execute as mock } from './mock.js';
import { execute as unlock } from './unlock.js';

const lockOptions = (sub) => sub
  .addUserOption((option) => option.setName('member').setDescription('Member to lock (omit to list active locks)'))
  .addIntegerOption((option) => option.setName('days').setDescription('Days').setMinValue(0).setMaxValue(365))
  .addIntegerOption((option) => option.setName('hours').setDescription('Hours').setMinValue(0).setMaxValue(720))
  .addIntegerOption((option) => option.setName('minutes').setDescription('Minutes').setMinValue(0).setMaxValue(1440))
  .addIntegerOption((option) => option.setName('seconds').setDescription('Seconds').setMinValue(0).setMaxValue(86400));

export const data = slash('troll', 'Speech locks, mocking and releasing a member (bot owner only)')
  .addSubcommand((s) => lockOptions(s.setName('uwulock').setDescription('Lock a member into UwU speech for a set time')))
  .addSubcommand((s) => lockOptions(s.setName('lisplock').setDescription('Lock a member into lisp speech for a set time')))
  .addSubcommand((s) => lockOptions(s.setName('shakelock').setDescription('Lock a member into shaky text for a set time')))
  .addSubcommand((s) => s.setName('mock').setDescription('Repeat text or a member’s last message in mocking case')
    .addStringOption((option) => option.setName('text').setDescription('Text to mock').setMaxLength(500))
    .addUserOption((option) => option.setName('member').setDescription('Mock this member’s most recent message')))
  .addSubcommand((s) => s.setName('unlock').setDescription('Remove a speech lock from a member, or from everyone')
    .addUserOption((option) => option.setName('member').setDescription('Member to release (omit to clear every lock)')));

const handlers = { uwulock, lisplock, shakelock, mock, unlock };

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    // The locks were owner-only as standalone commands; keep that now they
    // live under /troll, which anyone can see in the picker.
    if (sub !== 'mock' && !isBotOwner(interaction.user.id)) {
      await respond(interaction, { content: 'Only a bot owner can use speech locks.', ephemeral: true });
      return;
    }
    const handler = handlers[sub];
    if (handler) await handler(interaction);
  });
}
