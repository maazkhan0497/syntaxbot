/**
 * Ten staff-role designs for `/setupstaffroles`.
 *
 * Each design is a ladder of role names exactly as supplied (decorative
 * Unicode, emoji and separators preserved). Colours are not part of the
 * designs, so roles are created with Discord's default colour; permissions are
 * inherited from the AOTR ladder by rank position, and Administrator is never
 * granted.
 */
import {
  SETUP_FAILED_MESSAGE, STAFF_ROLE_SPECS, findExistingRole, permissionNames,
} from './staff-roles.js';

export const TEMPLATE_STAFF_DESIGN_PREFIX = 'roles:';

/** AOTR rungs without the utility "Bots only" role. */
const LADDER = STAFF_ROLE_SPECS.filter((spec) => spec.key !== 'bots-only');

export const STAFF_ROLE_DESIGNS = [
  {
    key: 'royal',
    label: 'Royal',
    roles: [
      '♛・𝐎𝐖𝐍𝐄𝐑',
      '♜・𝐂𝐎 𝐎𝐖𝐍𝐄𝐑',
      '⚜️・𝐀𝐒𝐒𝐈𝐒𝐓𝐀𝐍𝐓',
      '🦢・𝐂𝐎𝐌𝐌𝐔𝐍𝐈𝐓𝐘 𝐌𝐀𝐍𝐀𝐆𝐄𝐑',
      '🔧・𝐒𝐓𝐀𝐅𝐅 𝐌𝐀𝐍𝐀𝐆𝐄𝐑',
      '📋・𝐌𝐀𝐍𝐀𝐆𝐄𝐌𝐄𝐍𝐓',
      '🪽・𝐀𝐃𝐌𝐈𝐍𝐒',
      '🔱・𝐒𝐄𝐍𝐈𝐎𝐑 𝐌𝐎𝐃',
      '🪬・𝐌𝐎𝐃',
      '⌛・𝐓𝐑𝐈𝐀𝐋 𝐌𝐎𝐃',
      '🧿・𝐇𝐄𝐋𝐏𝐄𝐑𝐒',
      '🌹・𝐒𝐓𝐀𝐅𝐅',
    ],
  },
  {
    key: 'gothic',
    label: 'Gothic',
    roles: [
      '𓆩♛𓆪・𝕺𝖂𝕹𝕰𝕽',
      '⚜・𝕮𝕺 𝕺𝖂𝕹𝕰𝕽',
      '♚・𝕬𝕾𝕾𝕴𝕾𝕿𝕬𝕹𝕿',
      '🦅・𝕮𝕺𝕸𝕸𝖀𝕹𝕴𝕿𝖄 𝕸𝕬𝕹𝕬𝕲𝕰𝕽',
      '🛠・𝕾𝕿𝕬𝕱𝕱 𝕸𝕬𝕹𝕬𝕲𝕰𝕽',
      '📜・𝕸𝕬𝕹𝕬𝕲𝕰𝕸𝕰𝕹𝕿',
      '🦇・𝕬𝕯𝕸𝕴𝕹𝕾',
      '⚔・𝕾𝕰𝕹𝕴𝕺𝕽 𝕸𝕺𝕯',
      '🗡・𝕸𝕺𝕯',
      '🕰・𝕿𝕽𝕴𝕬𝕷 𝕸𝕺𝕯',
      '🦋・𝕳𝕰𝕷𝕻𝕰𝕽𝕾',
      '🕯・𝕾𝕿𝕬𝕱𝕱',
    ],
  },
  {
    key: 'minimal-luxury',
    label: 'Minimal luxury',
    roles: [
      '◇・𝐎𝐖𝐍𝐄𝐑',
      '◆・𝐂𝐎 𝐎𝐖𝐍𝐄𝐑',
      '♔・𝐀𝐒𝐒𝐈𝐒𝐓𝐀𝐍𝐓',
      '⌘・𝐂𝐎𝐌𝐌𝐔𝐍𝐈𝐓𝐘 𝐌𝐀𝐍𝐀𝐆𝐄𝐑',
      '⌖・𝐒𝐓𝐀𝐅𝐅 𝐌𝐀𝐍𝐀𝐆𝐄𝐑',
      '▤・𝐌𝐀𝐍𝐀𝐆𝐄𝐌𝐄𝐍𝐓',
      '✧・𝐀𝐃𝐌𝐈𝐍𝐒',
      '✦・𝐒𝐄𝐍𝐈𝐎𝐑 𝐌𝐎𝐃',
      '❖・𝐌𝐎𝐃',
      '◈・𝐓𝐑𝐈𝐀𝐋 𝐌𝐎𝐃',
      '⊹・𝐇𝐄𝐋𝐏𝐄𝐑𝐒',
    ],
  },
  {
    key: 'dark-anime',
    label: 'Dark anime',
    roles: [
      '☠・𝖔𝖜𝖓𝖊𝖗',
      '🩸・𝖈𝖔-𝖔𝖜𝖓𝖊𝖗',
      '👁️・𝖆𝖘𝖘𝖎𝖘𝖙𝖆𝖓𝖙',
      '⛩️・𝖈𝖔𝖒𝖒𝖚𝖓𝖎𝖙𝖞 𝖒𝖆𝖓𝖆𝖌𝖊𝖗',
      '🗝️・𝖘𝖙𝖆𝖋𝖋 𝖒𝖆𝖓𝖆𝖌𝖊𝖗',
      '🕸️・𝖒𝖆𝖓𝖆𝖌𝖊𝖒𝖊𝖓𝖙',
      '🌑・𝖆𝖉𝖒𝖎𝖓',
      '🔥・𝖘𝖊𝖓𝖎𝖔𝖗 𝖒𝖔𝖉',
      '🗡️・𝖒𝖔𝖉',
      '🌘・𝖙𝖗𝖎𝖆𝖑 𝖒𝖔𝖉',
      '🕷️・𝖍𝖊𝖑𝖕𝖊𝖗',
    ],
  },
  {
    key: 'celestial',
    label: 'Celestial',
    roles: [
      '☀️・𝐒𝐎𝐕𝐄𝐑𝐄𝐈𝐆𝐍',
      '🌟・𝐂𝐎 𝐒𝐎𝐕𝐄𝐑𝐄𝐈𝐆𝐍',
      '🌙・𝐀𝐒𝐓𝐑𝐀',
      '☁️・𝐂𝐎𝐌𝐌𝐔𝐍𝐈𝐓𝐘 𝐌𝐀𝐍𝐀𝐆𝐄𝐑',
      '🪐・𝐒𝐓𝐀𝐅𝐅 𝐌𝐀𝐍𝐀𝐆𝐄𝐑',
      '🌠・𝐂𝐎𝐔𝐍𝐂𝐈𝐋',
      '🌈・𝐀𝐃𝐌𝐈𝐍𝐒',
      '💫・𝐒𝐄𝐍𝐈𝐎𝐑 𝐌𝐎𝐃',
      '🌌・𝐌𝐎𝐃',
      '🌤️・𝐓𝐑𝐈𝐀𝐋 𝐌𝐎𝐃',
      '✨・𝐇𝐄𝐋𝐏𝐄𝐑𝐒',
    ],
  },
  {
    key: 'ancient-order',
    label: 'Ancient order',
    roles: [
      '𓂀・𝐏𝐇𝐀𝐑𝐀𝐎𝐇',
      '𓆣・𝐕𝐈𝐂𝐄 𝐏𝐇𝐀𝐑𝐀𝐎𝐇',
      '𓅓・𝐎𝐑𝐀𝐂𝐋𝐄',
      '𓃭・𝐇𝐈𝐆𝐇 𝐂𝐎𝐔𝐍𝐂𝐈𝐋',
      '𓄿・𝐆𝐔𝐀𝐑𝐃𝐈𝐀𝐍',
      '𓋹・𝐒𝐂𝐑𝐈𝐁𝐄',
      '𓆏・𝐒𝐄𝐍𝐈𝐎𝐑 𝐆𝐔𝐀𝐑𝐃',
      '𓃠・𝐆𝐔𝐀𝐑𝐃',
      '𓇼・𝐀𝐏𝐏𝐑𝐄𝐍𝐓𝐈𝐂𝐄',
      '𓊝・𝐀𝐒𝐒𝐈𝐒𝐓𝐀𝐍𝐓',
    ],
  },
  {
    key: 'crimson',
    label: 'Crimson',
    roles: [
      '🥀・𝐂𝐑𝐈𝐌𝐒𝐎𝐍 𝐊𝐈𝐍𝐆',
      '🦊・𝐂𝐑𝐈𝐌𝐒𝐎𝐍 𝐇𝐄𝐈𝐑',
      '🐉・𝐂𝐑𝐈𝐌𝐒𝐎𝐍 𝐂𝐎𝐔𝐍𝐂𝐈𝐋',
      '🧨・𝐒𝐓𝐀𝐅𝐅 𝐃𝐈𝐑𝐄𝐂𝐓𝐎𝐑',
      '🧱・𝐒𝐓𝐀𝐅𝐅 𝐂𝐎𝐎𝐑𝐃𝐈𝐍𝐀𝐓𝐎𝐑',
      '🧭・𝐌𝐀𝐍𝐀𝐆𝐄𝐑',
      '🦾・𝐀𝐃𝐌𝐈𝐍',
      '🦈・𝐒𝐄𝐍𝐈𝐎𝐑 𝐌𝐎𝐃',
      '🐺・𝐌𝐎𝐃',
      '🦝・𝐓𝐑𝐈𝐀𝐋 𝐌𝐎𝐃',
    ],
  },
  {
    key: 'secret-society',
    label: 'Secret society',
    roles: [
      '⌬・𝐓𝐇𝐄 𝐏𝐑𝐈𝐌𝐄',
      '⛧・𝐓𝐇𝐄 𝐒𝐄𝐂𝐎𝐍𝐃',
      '☷・𝐓𝐇𝐄 𝐂𝐎𝐔𝐍𝐂𝐈𝐋',
      '⟁・𝐓𝐇𝐄 𝐎𝐕𝐄𝐑𝐒𝐄𝐄𝐑',
      '⟡・𝐓𝐇𝐄 𝐌𝐀𝐍𝐀𝐆𝐄𝐑',
      '⟠・𝐓𝐇𝐄 𝐀𝐑𝐂𝐇𝐈𝐕𝐈𝐒𝐓',
      '⧫・𝐓𝐇𝐄 𝐄𝐍𝐅𝐎𝐑𝐂𝐄𝐑',
      '⧖・𝐓𝐇𝐄 𝐖𝐀𝐑𝐃𝐄𝐍',
      '⧗・𝐓𝐇𝐄 𝐀𝐏𝐏𝐑𝐄𝐍𝐓𝐈𝐂𝐄',
    ],
  },
  {
    key: 'medieval',
    label: 'Medieval',
    roles: [
      '🦁・𝐇𝐈𝐆𝐇 𝐊𝐈𝐍𝐆',
      '🐎・𝐊𝐈𝐍𝐆\'𝐒 𝐇𝐄𝐈𝐑',
      '🛡️・𝐋𝐎𝐑𝐃 𝐂𝐎𝐌𝐌𝐀𝐍𝐃𝐄𝐑',
      '🏰・𝐂𝐀𝐒𝐓𝐋𝐄 𝐌𝐀𝐒𝐓𝐄𝐑',
      '🪓・𝐂𝐇𝐈𝐄𝐅 𝐆𝐔𝐀𝐑𝐃',
      '🏹・𝐑𝐎𝐘𝐀𝐋 𝐀𝐃𝐌𝐈𝐍',
      '🐗・𝐊𝐍𝐈𝐆𝐇𝐓',
      '🦌・𝐒𝐐𝐔𝐈𝐑𝐄',
      '🪶・𝐌𝐄𝐒𝐒𝐄𝐍𝐆𝐄𝐑',
    ],
  },
  {
    key: 'phantom',
    label: 'Phantom',
    roles: [
      '𖤐・𝐏𝐇𝐀𝐍𝐓𝐎𝐌 𝐋𝐎𝐑𝐃',
      '𖣘・𝐏𝐇𝐀𝐍𝐓𝐎𝐌 𝐇𝐄𝐈𝐑',
      '𖤍・𝐏𝐇𝐀𝐍𝐓𝐎𝐌 𝐂𝐎𝐔𝐍𝐂𝐈𝐋',
      '𖠌・𝐏𝐇𝐀𝐍𝐓𝐎𝐌 𝐌𝐀𝐍𝐀𝐆𝐄𝐑',
      '𖥔・𝐏𝐇𝐀𝐍𝐓𝐎𝐌 𝐀𝐃𝐌𝐈𝐍',
      '𖦹・𝐏𝐇𝐀𝐍𝐓𝐎𝐌 𝐒𝐄𝐍𝐈𝐎𝐑',
      '𖧷・𝐏𝐇𝐀𝐍𝐓𝐎𝐌 𝐌𝐎𝐃',
      '𖨆・𝐏𝐇𝐀𝐍𝐓𝐎𝐌 𝐓𝐑𝐈𝐀𝐋',
    ],
  },
];

/** `roles:<key>` -> design, or null. */
export function getStaffDesign(template) {
  const value = String(template || '');
  if (!value.startsWith(TEMPLATE_STAFF_DESIGN_PREFIX)) return null;
  const key = value.slice(TEMPLATE_STAFF_DESIGN_PREFIX.length);
  return STAFF_ROLE_DESIGNS.find((design) => design.key === key) || null;
}

export function staffDesignTemplates() {
  return STAFF_ROLE_DESIGNS.map((design) => ({
    template: `${TEMPLATE_STAFF_DESIGN_PREFIX}${design.key}`,
    key: design.key,
    label: `🎨 ${design.label}`,
  }));
}

/** The AOTR rung whose permissions this position inherits. */
function tierFor(index, count) {
  if (count <= 1) return LADDER[0];
  const ratio = index / (count - 1);
  const at = Math.round(ratio * (LADDER.length - 1));
  return LADDER[Math.min(LADDER.length - 1, Math.max(0, at))];
}

/** Role specs for one design, highest first. */
export function designRoleSpecs(template) {
  const design = getStaffDesign(template);
  if (!design) return [];
  const count = design.roles.length;
  return design.roles.map((name, index) => {
    const tier = tierFor(index, count);
    return {
      key: `${design.key}-${index}`,
      name,
      color: 0,
      permissions: (tier?.permissions || []).filter((permission) => permission !== 'Administrator'),
      hoist: true,
      mentionable: false,
      keepAdminIfPresent: false,
      tier: tier?.key || null,
    };
  });
}

/**
 * Same plan shape as `planStaffRoles`, but driven by a design's ladder. The
 * checks match the hand-written templates: enough room under the bot, no
 * unreachable roles, no integration-managed roles.
 */
export function planDesignRoles({ roles = [], botHighestPosition = 0, template } = {}) {
  const specs = designRoleSpecs(template);
  if (!specs.length) return { ok: false, error: 'Unknown role design.', actions: [] };
  if (!Number.isFinite(botHighestPosition) || botHighestPosition < specs.length + 1) {
    return { ok: false, error: SETUP_FAILED_MESSAGE, actions: [] };
  }

  const actions = specs.map((spec, index) => ({
    spec,
    index,
    position: botHighestPosition - 1 - index,
    role: findExistingRole(spec, roles),
    template,
  }));

  const unreachable = actions.filter((action) => action.role && (action.role.position || 0) >= botHighestPosition);
  if (unreachable.length) {
    return {
      ok: false,
      error: `${SETUP_FAILED_MESSAGE}\nRoles blocking the setup: ${unreachable.map((action) => `**${action.role.name}**`).join(', ')}`,
      actions: [],
    };
  }

  const managed = actions.filter((action) => action.role?.managed);
  if (managed.length) {
    return {
      ok: false,
      error: `❌ Setup Failed! These roles are managed by an integration and cannot be edited: ${managed.map((action) => `**${action.role.name}**`).join(', ')}.`,
      actions: [],
    };
  }

  return { ok: true, error: null, actions };
}

/** Roles a design would grant each permission tier to, for the preview. */
export function designTierSummary(template) {
  return designRoleSpecs(template).map((spec) => ({
    name: spec.name,
    tier: spec.tier,
    permissions: permissionNames(spec).length,
  }));
}

export const __testing = { LADDER, tierFor, getStaffDesign, designRoleSpecs, planDesignRoles };
