/**
 * Accent colours of the high weapon tiers (used by the swing trail, glitter, motes, hit sparks):
 * Truyền thuyết gold, Thần Thoại red, Pháp Tướng bright imperial gold.
 */
export function tierAccent(tier: number): number {
  return tier >= 5 ? 0xffe14d : tier >= 4 ? 0xff3b4f : tier >= 3 ? 0xffd23f : 0xffe680;
}

/** Truyền thuyết and up: how much more each tier adds (0 below Truyền thuyết, 1 / 2 / 3 above). */
export function tierRank(tier: number): number {
  return Math.max(0, Math.min(3, tier - 2));
}
