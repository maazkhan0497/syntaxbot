/** Minimal i18n helper: each command owns its own translation table. */

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'ru', label: 'Русский' },
];

export const LANGUAGE_CODES = LANGUAGES.map((l) => l.code);

export function resolveLanguage(code) {
  if (!code) return 'en';
  const match = LANGUAGE_CODES.find((c) => c === String(code).toLowerCase().slice(0, 2));
  return match || 'en';
}

export function languageLabel(code) {
  return LANGUAGES.find((l) => l.code === code)?.label || 'English';
}

export function t(lang, table, key, vars = {}) {
  const resolved = resolveLanguage(lang);
  const template = table?.[resolved]?.[key] ?? table?.en?.[key] ?? key;
  return String(template).replace(/\{(\w+)\}/g, (match, name) =>
    vars[name] === undefined ? match : String(vars[name]),
  );
}

export const common = {
  en: {
    on: 'enabled',
    off: 'disabled',
    enabled: 'Enabled',
    disabled: 'Disabled',
    saved: 'Settings saved.',
    error: 'Something went wrong. The error has been logged.',
    noPermission: 'You need the **Manage Server** permission to use this.',
    guildOnly: 'This command only works inside a server.',
    premiumOnly: 'This feature is part of **Premium**. Use `/premium` to see how to unlock it.',
    premium: 'Premium',
    free: 'Free',
    inherits: 'inherit',
    channelNotAllowed:
      'I cannot read {channel}. Give me the **View Channel** and **Read Message History** permissions there.',
    invalidNumber: '`{value}` is not a valid number between {min} and {max}.',
    noData:
      'I have not learned anything here yet. Let me read some messages first, or run the same command in a busier channel.',
    cooldown: 'Slow down — try again in **{seconds}s**.',
    language: 'Language',
    yes: 'Yes',
    no: 'No',
    none: 'none',
    unknown: 'unknown',
  },
  ru: {
    on: 'включено',
    off: 'выключено',
    enabled: 'Включено',
    disabled: 'Выключено',
    saved: 'Настройки сохранены.',
    error: 'Что-то пошло не так. Ошибка записана в журнал.',
    noPermission: 'Для этого нужно право **Управлять сервером**.',
    guildOnly: 'Эта команда работает только на сервере.',
    premiumOnly: 'Это функция **Premium**. Подробности в `/premium`.',
    premium: 'Premium',
    free: 'Бесплатно',
    inherits: 'как на сервере',
    channelNotAllowed:
      'Я не могу читать {channel}. Дайте мне права **Просмотр канала** и **История сообщений**.',
    invalidNumber: '`{value}` — не число от {min} до {max}.',
    noData:
      'Здесь я ещё ничего не выучил. Дайте мне прочитать сообщения или выполните команду в более активном канале.',
    cooldown: 'Не так быстро — попробуйте через **{seconds} с**.',
    language: 'Язык',
    yes: 'Да',
    no: 'Нет',
    none: 'нет',
    unknown: 'неизвестно',
  },
};

export function c(lang, key, vars) {
  return t(lang, common, key, vars);
}
