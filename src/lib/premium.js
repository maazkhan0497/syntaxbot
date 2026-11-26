/** Free vs premium limits. Keep every number here so the tiers stay honest. */

export const PREMIUM_LIMITS = {
  free: {
    cooldownSeconds: 15,
    autogenTypes: ['text', 'bruh', 'impact', 'demotivator', 'rage', 'comics'],
    maxAutogenChannels: 3,
    minIntervalMinutes: 15,
    minAutogenEvery: 30,
    maxFilters: 10,
    emojiImages: false,
    customCabinet: false,
    maxImagesPerPost: 1,
    historyDays: 7,
  },
  premium: {
    cooldownSeconds: 3,
    autogenTypes: [
      'text',
      'bruh',
      'impact',
      'demotivator',
      'rage',
      'comics',
      'jacque',
      'lobster',
      'dialog',
      'emoji',
    ],
    maxAutogenChannels: 50,
    minIntervalMinutes: 1,
    minAutogenEvery: 5,
    maxFilters: 200,
    emojiImages: true,
    customCabinet: true,
    maxImagesPerPost: 4,
    historyDays: 90,
  },
};

export const ALL_GENERATION_TYPES = PREMIUM_LIMITS.premium.autogenTypes;

export function limitsFor(premium) {
  return premium ? PREMIUM_LIMITS.premium : PREMIUM_LIMITS.free;
}

export function cooldownFor(premium) {
  return limitsFor(premium).cooldownSeconds;
}

export function isTypeAllowed(type, premium) {
  return limitsFor(premium).autogenTypes.includes(type);
}

export function premiumTypes(premium) {
  return limitsFor(premium).autogenTypes;
}
