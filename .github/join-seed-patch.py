p = 'src/index.js'
s = open(p).read()
if 'guild_join_seed:1543588285841022976' in s:
    print('already patched')
else:
    anchor = '''    } catch (error) {
      log.warn(`giveaway seed failed: ${error?.message || error}`);
    }
'''
    assert s.count(anchor) == 1, s.count(anchor)
    block = anchor + '''
    // One-time approval + full command registration for The Radcat Pirates.
    try {
      const joinSeedKey = 'guild_join_seed:1543588285841022976';
      if (getMeta(joinSeedKey) !== '1') {
        const joinGuildId = '1543588285841022976';
        const joinGuild = ready.guilds.cache.get(joinGuildId)
          || await ready.guilds.fetch(joinGuildId).catch(() => null);
        if (joinGuild) {
          addAllowedGuild(joinGuildId);
          getGuildSettings(joinGuildId);
          await refreshInviteSnapshot(joinGuild).catch(() => {});
          const joinPayload = commandsForGuild(joinGuildId);
          await joinGuild.commands.set(joinPayload);
          setMeta(joinSeedKey, '1');
          log.info(`approved and registered ${joinPayload.length} commands in ${joinGuild.name} (${joinGuildId})`);
        }
      }
    } catch (error) {
      log.warn(`join seed failed: ${error?.message || error}`);
    }
'''
    s = s.replace(anchor, block)
    open(p, 'w').write(s)
    print('patched')
