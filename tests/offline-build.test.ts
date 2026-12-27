import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { runInNewContext } from 'node:vm';
import { resolve, join } from 'node:path';

it('serves the SQLite worker offline with the VFS query while excluding private APIs', async () => {
  const origin = 'https://family.example';
  const worker = '/sqlite/sqlite3-opfs-async-proxy.js';
  let dispatch!: (event: object) => void;
  const cache = {
    match: (request: Request, options: CacheQueryOptions) =>
      !options.ignoreSearch && request.url === origin + worker + '?vfs=opfs' ? 'cached script' : undefined,
  };
  const self = {
    location: { origin },
    addEventListener(name: string, handler: typeof dispatch) {
      if (name === 'fetch') dispatch = handler;
    },
  };
  const source = readFileSync('scripts/sw-template.js', 'utf8');
  for (const name of ['opfs', 'opfs-wl']) expect(source).toContain(worker + '?vfs=' + name + "'");
  runInNewContext(source, {
    self, URL, caches: { open: async () => cache },
  });
  let result: Promise<string> | undefined;
  const respondWith = (response: Promise<string>) => { result = response; };
  dispatch({ request: new Request(origin + '/api/family?op=head'), respondWith });
  expect(result).toBeUndefined();
  dispatch({ request: new Request(origin + worker + '?vfs=opfs'), respondWith });
  expect(await result).toBe('cached script');
});

it('loads current online navigation, respects authorization and falls back offline', async () => {
  const origin = 'https://family.example';
  let dispatch!: (event: object) => void;
  const offline = new Response('previous complete release');
  const self = {
    location: { origin },
    addEventListener(name: string, handler: typeof dispatch) {
      if (name === 'fetch') dispatch = handler;
    },
  };
  let online: Response | undefined = new Response('latest release');
  runInNewContext(readFileSync('scripts/sw-template.js', 'utf8'), {
    self, URL, AbortSignal,
    caches: { open: async () => ({ match: async () => offline }) },
    fetch: async () => {
      if (!online) throw new TypeError('Network unavailable');
      return online;
    },
  });
  const navigate = () => {
    let result!: Promise<Response>;
    dispatch({
      request: { url: origin + '/', method: 'GET', mode: 'navigate', headers: new Headers() },
      respondWith(response: Promise<Response>) { result = response; },
    });
    return result;
  };
  expect(await navigate()).toBe(online);
  online = new Response('invite required', { status: 401 });
  expect((await navigate()).status).toBe(401);
  online = undefined;
  expect(await navigate()).toBe(offline);
});

it.each(['chunks', 'immutable/chunks'])('builds offline paths from %s', (folder) => {
  const cwd = mkdtempSync(join(tmpdir(), 'pili-offline-'));
  try {
    const dir = join(cwd, '.next/static', folder);
    mkdirSync(dir, { recursive: true });
    mkdirSync(join(cwd, 'public/assets'), { recursive: true });
    mkdirSync(join(cwd, 'scripts'));
    writeFileSync(join(cwd, 'scripts/sw-template.js'), readFileSync('scripts/sw-template.js'));
    writeFileSync(join(dir, 'game.js'), '');
    writeFileSync(join(dir, 'game.css'), '');
    writeFileSync(join(dir, 'game.js.map'), '');
    writeFileSync(join(cwd, 'public/assets/A B.webp'), '');
    execFileSync(process.execPath, [resolve('scripts/finalize-assets.mjs')], { cwd });
    const sw = readFileSync(join(cwd, 'public/sw.js'), 'utf8');
    expect(sw).toContain('/_next/static/' + folder + '/game.js');
    expect(sw).toContain('/_next/static/' + folder + '/game.css');
    expect(sw).toContain('/assets/A%20B.webp');
    expect(sw).not.toContain('game.js.map');
    expect(sw).not.toContain('pilirun-shell-v2');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
