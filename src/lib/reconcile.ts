import { DEFAULT_LEVEL_PROGRESS, DEFAULT_POWER_CHARGES, mergeLevelProgress } from './progression';
import type { SavedData } from './types';
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
// Combine only non-overlapping edits. Keep both copies intact on an ambiguous spend,
// missing ancestor, deletion, or concurrent change to files in a world.
export function reconcile(base: SavedData, left: SavedData, right: SavedData): SavedData | null {
  const original = base.levelProgress ?? DEFAULT_LEVEL_PROGRESS;
  const a = left.levelProgress ?? DEFAULT_LEVEL_PROGRESS,
    b = right.levelProgress ?? DEFAULT_LEVEL_PROGRESS;
  const edits = (p: typeof a) => new Set(p.creditedRuns ?? []);
  const ancestor = edits(original),
    local = edits(a),
    remote = edits(b);
  for (const id of ancestor) if (!local.has(id) || !remote.has(id)) return null;
  for (const id of local) if (!ancestor.has(id) && remote.has(id)) return null;
  for (const key of ['scenarios', 'draftScenario', 'characters', 'tracks', 'music'] as const)
    if (!equal(left[key], right[key])) return null;
  const pref = { ...left.preferences };
  for (const key of new Set([
    ...Object.keys(base.preferences),
    ...Object.keys(left.preferences),
    ...Object.keys(right.preferences),
  ]) as Set<keyof typeof pref>) {
    if (equal(left.preferences[key], right.preferences[key])) continue;
    if (equal(left.preferences[key], base.preferences[key]))
      Object.assign(pref, { [key]: right.preferences[key] });
    else if (!equal(right.preferences[key], base.preferences[key])) return null;
  }
  if (
    base.runs.some(
      (r) => !left.runs.some((l) => l.id === r.id) || !right.runs.some((l) => l.id === r.id),
    )
  )
    return null;
  const progress = mergeLevelProgress(a, b);
  const coins = (a.coins ?? 0) + (b.coins ?? 0) - (original.coins ?? 0);
  if (coins < 0) return null;
  progress.coins = coins;
  const charges = { ...DEFAULT_POWER_CHARGES } as Record<string, number>;
  for (const id of Object.keys(charges)) {
    const before = original.powerCharges?.[id] ?? charges[id];
    charges[id] = (a.powerCharges?.[id] ?? before) + (b.powerCharges?.[id] ?? before) - before;
    if (charges[id] < 0) return null;
  }
  progress.powerCharges = charges;
  progress.characterLevel = Math.min(
    20,
    a.characterLevel + b.characterLevel - original.characterLevel,
  );
  progress.revisionTime = Date.now();
  const runs = Array.from(new Map([...left.runs, ...right.runs].map((r) => [r.id, r])).values());
  return {
    ...left,
    preferences: pref,
    levelProgress: progress,
    runs,
    characterLevel: progress.characterLevel,
    unlockedPowers: progress.unlockedPowers,
  };
}
