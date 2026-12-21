export const CHAT_CONFIG = {
  messageMaxLength: 4000,
  pageSize: 30,
  inboxPageSize: 30,
  groupWindowMs: 5 * 60_000,
  typingThrottleMs: 900,
  typingTimeoutMs: 3_000,
  nearBottomPx: 120,
  listingCardCooldownMs: 60_000,
} as const;