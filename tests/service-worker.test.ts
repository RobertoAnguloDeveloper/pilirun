import { readFileSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';
import { BUILTIN_MUSIC } from '../src/lib/builtin-music';

it('retains successful precache entries when one asset is missing', async () => {
  const listeners: Record<
    string,
    (event: { waitUntil: (promise: Promise<void>) => void }) => void
  > = {};
  const stored = new Set<string>();
  const warn = vi.fn();
  const skipWaiting = vi.fn(() => {
    expect(stored.has('/_next/static/test.js')).toBe(true);
  });
  const cache = {
    add: async (url: string) => {
      if (url === '/icon.svg') throw new Error('404');
      stored.add(url);
    },
    match: async () => ({ text: async () => '<script src="/_next/static/test.js"></script>' }),
  };
  runInNewContext(readFileSync('scripts/sw-template.js', 'utf8'), {
    self: {
      skipWaiting,
      addEventListener: (name: string, handler: (typeof listeners)[string]) => {
        listeners[name] = handler;
      },
    },
    caches: { open: async () => cache },
    console: { warn },
  });
  let installation!: Promise<void>;
  listeners.install({
    waitUntil: (promise) => {
      installation = promise;
    },
  });
  await expect(installation).resolves.toBeUndefined();
  expect(skipWaiting).toHaveBeenCalledOnce();
  expect(stored.has('/')).toBe(true);
  expect(stored.has('/workers/storage.worker.js')).toBe(true);
  expect(stored.has('/_next/static/test.js')).toBe(true);
  expect(stored.has('/icon.svg')).toBe(false);
  for (const track of BUILTIN_MUSIC) {
    expect(stored.has(`/assets/bmg/${track.file}.mp3`)).toBe(true);
  }
  expect(stored.has('/assets/pili-idle-0.webp')).toBe(true);
  for (const asset of [
    'obstacle-log', 'obstacle-rock', 'obstacle-branch',
    'environment-pine', 'environment-oak', 'environment-foliage', 'environment-spire',
  ]) {
    expect(stored.has(`/assets/generated/${asset}.webp`)).toBe(true);
    expect(statSync(`public/assets/generated/${asset}.webp`).size).toBeLessThan(150_000);
  }
  expect(warn).toHaveBeenCalledOnce();
});
