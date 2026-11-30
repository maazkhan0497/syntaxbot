/**
 * /lisplock — bot-owner only. Forces one member to speak with a written lisp
 * for a chosen number of days/hours/minutes/seconds. Run it without a member
 * to see active lisp locks.
 */
import { runTextLock } from '../lib/text-lock-command.js';
import { safeExecute, slash } from './util.js';

export const data = slash('lisplock', 'Lock a member into lisp speech for a set time (bot owner only)')
  .addUserOption((option) => option.setName('member').setDescription('Member to lock (omit to list active locks)'))
  .addIntegerOption((option) => option.setName('days').setDescription('Days').setMinValue(0).setMaxValue(365))
  .addIntegerOption((option) => option.setName('hours').setDescription('Hours').setMinValue(0).setMaxValue(720))
  .addIntegerOption((option) => option.setName('minutes').setDescription('Minutes').setMinValue(0).setMaxValue(1440))
  .addIntegerOption((option) => option.setName('seconds').setDescription('Seconds').setMinValue(0).setMaxValue(86400));

export async function execute(interaction) {
  await safeExecute(interaction, () => runTextLock(interaction, 'lisp'));
}
