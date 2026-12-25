def patch(path, pairs):
    s = open(path).read()
    for old, new in pairs:
        if old not in s:
            raise SystemExit('anchor not found in ' + path + ': ' + repr(old[:60]))
        s = s.replace(old, new, 1)
    open(path, 'w').write(s)

sm = 'src/lib/simple-mode.js'
patch(sm, [
    ("import { getGuildSettings } from './store.js';",
     "import { getGuildSettings, getMeta, setMeta } from './store.js';"),
    ("/** True when this server uses simple mode. */\n",
     "/** Servers that keep the full command list even when SIMPLE_MODE is on. */\nconst EXEMPT_KEY = 'simple_mode_exempt_guilds';\n\nexport function isSimpleModeExempt(guildId) {\n  const id = String(guildId || '');\n  if (!id) return false;\n  try {\n    const parsed = JSON.parse(getMeta(EXEMPT_KEY) || '[]');\n    return Array.isArray(parsed) && parsed.map(String).includes(id);\n  } catch {\n    return false;\n  }\n}\n\nexport function setSimpleModeExempt(guildId, on = true) {\n  const id = String(guildId || '').trim();\n  if (!/^\\d{5,32}$/.test(id)) return false;\n  let list = [];\n  try {\n    const parsed = JSON.parse(getMeta(EXEMPT_KEY) || '[]');\n    if (Array.isArray(parsed)) list = parsed.map(String);\n  } catch {\n    list = [];\n  }\n  const next = on ? [...new Set([...list, id])] : list.filter((entry) => entry !== id);\n  setMeta(EXEMPT_KEY, JSON.stringify(next));\n  return true;\n}\n\n/** True when this server uses simple mode. */\n"),
    ("export function isSimpleMode(guildId) {\n  if (config.simpleMode) return true;",
     "export function isSimpleMode(guildId) {\n  if (guildId && isSimpleModeExempt(guildId)) return false;\n  if (config.simpleMode) return true;"),
])

idx = 'src/index.js'
patch(idx, [
    ("import { isSimpleMode, isSimpleCommand } from './lib/simple-mode.js';",
     "import { isSimpleMode, isSimpleCommand, setSimpleModeExempt } from './lib/simple-mode.js';"),
    ("if (getMeta(joinSeedKey) !== '1') {", "if (getMeta(joinSeedKey) !== '2') {"),
    ("          addAllowedGuild(joinGuildId);\n          getGuildSettings(joinGuildId);\n",
     "          addAllowedGuild(joinGuildId);\n          getGuildSettings(joinGuildId);\n          setSimpleModeExempt(joinGuildId, true);\n"),
    ("setMeta(joinSeedKey, '1');", "setMeta(joinSeedKey, '2');"),
])
print('patched full commands')
