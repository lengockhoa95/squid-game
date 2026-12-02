/**
 * Nhịp trận Thủ Thành: weapons and monsters all attack this much slower, so every hit and effect
 * can be seen. Weapon cooldowns, monster attack cooldowns, gate damage and every monster "…Every"
 * rhythm are scaled by it.
 */
export const PACE = 1.3;

/** A copy of a tuning object with every `…Every` interval (seconds) stretched by PACE. */
export function paced<T extends object>(o: T): T {
  const out: Record<string, unknown> = { ...(o as Record<string, unknown>) };
  for (const k of Object.keys(out)) if (k.endsWith('Every') && typeof out[k] === 'number') out[k] = (out[k] as number) * PACE;
  return out as T;
}
