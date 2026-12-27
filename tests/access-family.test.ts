import { it, expect, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { randomBytes } from 'node:crypto';
import { proxy } from '../src/proxy';
import { POST as invite } from '../src/app/api/invite/route';
import { POST as cloud } from '../src/app/api/family/route';
const host = 'https://family.example';
afterEach(() => vi.unstubAllEnvs());
it('denies an unconfigured deployment and revoked device, while allowing an invited device', async () => {
  vi.stubEnv('VERCEL', '1');
  vi.stubEnv('PILIRUN_INVITE', '');
  const r = new NextRequest(host);
  expect(proxy(r).status).toBe(401);
  const secret = randomBytes(32).toString('hex');
  vi.stubEnv('PILIRUN_INVITE', secret);
  const issue = (value: string) =>
    invite(
      new NextRequest(host + '/api/invite', {
        method: 'POST',
        headers: { Origin: host },
        body: new URLSearchParams({ invite: value }),
      }),
    );
  expect((await issue('invalid')).status).toBe(403);
  const accepted = await issue(secret);
  expect(accepted.status).toBe(303);
  if (!('cookies' in accepted)) throw Error('Missing cookie');
  const c = (accepted as import('next/server').NextResponse).cookies.get('pili-device')!;
  expect(c.httpOnly && c.secure).toBe(true);
  r.cookies.set(c.name, c.value);
  expect(proxy(r).status).toBe(200);
  vi.stubEnv('PILIRUN_INVITE', randomBytes(32).toString('hex'));
  expect(proxy(r).status).toBe(401);
  expect((await cloud(r)).status).toBe(403);
});
