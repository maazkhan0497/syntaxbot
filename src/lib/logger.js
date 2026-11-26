/**
 * Tiny leveled logger with optional JSON output for production log shippers.
 * No dependencies so the bot starts even before npm install of anything odd.
 */

const LEVELS = { trace: 10, debug: 20, info: 30, warn: 40, error: 50, silent: 100 };

function format(...args) {
  return args
    .map((value) => {
      if (typeof value === 'string') return value;
      if (value instanceof Error) return value.stack || value.message;
      try {
        return JSON.stringify(value);
      } catch {
        return String(value);
      }
    })
    .join(' ');
}

export function createLogger(levelName = 'info', scope = 'bot') {
  const threshold = LEVELS[levelName] ?? LEVELS.info;
  const json = process.env.LOG_FORMAT === 'json';

  const emit = (level, args) => {
    if ((LEVELS[level] ?? LEVELS.info) < threshold) return;
    const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} [${scope}] ${format(...args)}`;
    const stream = level === 'error' || level === 'warn' ? process.stderr : process.stdout;
    if (json) {
      stream.write(`${JSON.stringify({ time: new Date().toISOString(), level, scope, message: format(...args) })}\n`);
    } else {
      stream.write(`${line}\n`);
    }
  };

  return {
    trace: (...a) => emit('trace', a),
    debug: (...a) => emit('debug', a),
    info: (...a) => emit('info', a),
    warn: (...a) => emit('warn', a),
    error: (...a) => emit('error', a),
    child: (childScope) => createLogger(levelName, `${scope}:${childScope}`),
  };
}

export const logger = createLogger(process.env.LOG_LEVEL || 'info');
