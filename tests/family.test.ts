import { reconcile } from '../src/lib/reconcile';
import { DEFAULT_PREFERENCES, type SavedData } from '../src/lib/types';
import { castFor, completedChapters } from '../src/lib/story';
import { CHARACTERS } from '../src/lib/worlds';
import { hasAccess } from '../src/lib/profiles';
import { createScenario, scenarioSignature } from '../src/lib/scenario';
import { expect, it } from 'vitest';
import { applyRunProgression, DEFAULT_LEVEL_PROGRESS as initial } from '../src/lib/progression';
import { TRACKS } from '../src/lib/worlds';
import { mergeTracks } from '../src/lib/music';
const original: SavedData = {
  characters: [],
  scenarios: [],
  tracks: [],
  preferences: DEFAULT_PREFERENCES,
  runs: [],
  music: [],
  levelProgress: initial,
};
it('combines disjoint rewards with spending, never double applies or overspends', () => {
  const branch = (coins: number, id: string) => ({
    ...original,
    levelProgress: { ...initial, coins, creditedRuns: [id] },
  });
  expect(reconcile(original, branch(30, 'spent'), branch(60, 'earned'))?.levelProgress?.coins).toBe(
    40,
  );
  expect(reconcile(original, branch(5, 'spent'), branch(40, 'spent-2'))).toBeNull();
  expect(reconcile(original, branch(60, 'r'), branch(60, 'r'))).toBeNull();
});
it('keeps every role filled even after removal', () => {
  const cast = castFor([...CHARACTERS], {
    ...DEFAULT_PREFERENCES,
    characterId: 'kuro',
    cast: { 1: 'kuro', 2: 'removed' },
  });
  expect(cast).toHaveLength(9);
  expect(cast.slice(1).every((c) => c.id !== 'kuro')).toBe(true);
});
it('only restores memories for complete chapters in sequence', () => {
  const ids = TRACKS.map((t) => t.id);
  expect(completedChapters({ ...initial, completedLevelIds: ids.slice(1) })).toBe(0);
  expect(completedChapters({ ...initial, completedLevelIds: ids })).toBe(6);
});
it('keeps the pilot open but tests future limits', () => {
  expect(hasAccess('trial', 'campaign', 17)).toBe(true);
  expect(hasAccess('free', 'campaign', 2)).toBe(true);
  expect(hasAccess('free', 'campaign', 3)).toBe(false);
  expect(hasAccess('free', 'extra')).toBe(false);
});
it('invalidates a completed world after changing geometry', async () => {
  const s = createScenario();
  expect(await scenarioSignature(s)).not.toBe(
    await scenarioSignature({ ...s, length: s.length + 100 }),
  );
});
const run = {
  id: 'r1',
  trackId: 'draft',
  trackName: 'Draft',
  won: true,
  score: 20,
  coins: 15,
  distance: 50,
  perfects: 1,
  date: 1,
};
it('never credits a draft or a duplicate victory', () => {
  const ids = TRACKS.map((t) => t.id);
  expect(applyRunProgression(initial, run, ids)).toEqual(initial);
  const win = { ...run, trackId: ids[0] };
  const p = applyRunProgression(initial, win, ids);
  expect(applyRunProgression(p, win, ids)).toEqual(p);
});
it('protects official geometry from local overrides', () => {
  const t = TRACKS[0];
  expect(mergeTracks([t], [{ ...t, length: 1 }], [])[0].length).toBe(t.length);
});
