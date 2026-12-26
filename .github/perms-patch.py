#!/usr/bin/env python3
# Temporary patch runner for /staff perms wiring.
"""Temporary patch script: wire /staff perms into command-channel, staff and help menu."""
import pathlib
import subprocess
import sys

ROOT = pathlib.Path('.').resolve()


def patch(rel, old, new):
    path = ROOT / rel
    text = path.read_text(encoding='utf-8')
    count = text.count(old)
    if count != 1:
        print(f'{rel}: expected 1 match, found {count}')
        sys.exit(1)
    path.write_text(text.replace(old, new), encoding='utf-8')
    print(f'patched {rel}')


patch('src/lib/command-channel.js', 'function isOwnerRoleName(name) {', 'export function isOwnerRoleName(name) {')

patch(
    'src/commands/staff.js',
    "import { evaluateQuotaPeriod, recentStrikes } from '../lib/staff-quota.js';",
    "import { evaluateQuotaPeriod, recentStrikes } from '../lib/staff-quota.js';\nimport { buildPermissionReport, permissionReportEmbed } from '../lib/permission-report.js';",
)

patch(
    'src/commands/staff.js',
    "  .addSubcommand((s) => s.setName('info').setDescription('Show the staff help panel with moderation commands and boost info'))",
    "  .addSubcommand((s) => s.setName('info').setDescription('Show the staff help panel with moderation commands and boost info'))\n  .addSubcommand((s) => s.setName('perms').setDescription('Show your staff or member permissions and what you can do'))",
)

OLD_HANDLER = """    const publicView = (group === 'rank' && sub === 'list') || sub === 'info';

    if (sub === 'info') {
      await respond(interaction, staffHelpPayload(interaction.guild));
      return;
    }
"""

NEW_HANDLER = """    const publicView = (group === 'rank' && sub === 'list') || sub === 'info' || sub === 'perms';

    if (sub === 'info') {
      await respond(interaction, staffHelpPayload(interaction.guild));
      return;
    }
    if (sub === 'perms') {
      const report = buildPermissionReport({
        guild: interaction.guild,
        member: interaction.member,
        memberPermissions: interaction.memberPermissions,
      });
      await respond(interaction, {
        embeds: [permissionReportEmbed(report)],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }
"""

patch('src/commands/staff.js', OLD_HANDLER, NEW_HANDLER)

patch(
    'src/lib/help-menu.js',
    "      ['staff', 'staff ranks, announcement template, rank ladder and moderation stats'],",
    "      ['staff', 'staff ranks, your permissions report, announcement template, rank ladder and moderation stats'],",
)

subprocess.run(['git', 'config', 'user.name', 'github-actions[bot]'], check=True)
subprocess.run(['git', 'config', 'user.email', 'actions@users.noreply.github.com'], check=True)
subprocess.run(['git', 'add', 'src/lib/command-channel.js', 'src/commands/staff.js', 'src/lib/help-menu.js'], check=True)
subprocess.run(['git', 'commit', '-m', 'Add /staff perms permission report command'], check=True)
subprocess.run(['git', 'rm', '-q', '.github/workflows/apply-perms.yml', '.github/perms-patch.py'], check=True)
subprocess.run(['git', 'commit', '-m', 'Remove temporary /staff perms patch files'], check=True)
subprocess.run(['git', 'push', 'origin', 'HEAD:main'], check=True)
print('pushed')
