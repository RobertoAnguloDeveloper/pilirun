import type { NextRequest } from 'next/server';
import { authorized } from '@/lib/family-server';
import { createHash } from 'node:crypto';
const reject = (status: number) => new Response(null, { status });
const hash = /^[0-9a-f]{64}$/;
export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin || !authorized(req)) return reject(403);
  const key = process.env.PILIRUN_SUPABASE_KEY,
    base = process.env.PILIRUN_SUPABASE_URL;
  if (!process.env.PILIRUN_SERVER_TOKEN || !key || !base || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base)) return reject(503);
  const p = req.nextUrl.searchParams,
    profile = p.get('profile'),
    op = p.get('op'),
    id = p.get('id') ?? '';
  if (
    !['home', 'star'].includes(profile ?? '') ||
    Number(req.headers.get('content-length')) > 1100000
  )
    return reject(400);
  const send = async (path: string, method = 'GET', body?: unknown) => {
    const res = await fetch(base + '/rest/v1/' + path, {
      method,
      cache: 'no-store',
      headers: {
        apikey: key,
        'x-pili-server':process.env.PILIRUN_SERVER_TOKEN??'',
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw Error(String(res.status));
    return await res.json();
  };
  try {
    const filter = 'profile=eq.' + profile;
    if (op === 'head') return Response.json((await send('pili_heads?' + filter))[0] ?? null);
    if (op === 'commit') {
      const { version, blocks } = await req.json();
      if (
        !Number.isSafeInteger(version) ||
        version < 0 ||
        !Array.isArray(blocks) ||
        !blocks.length ||
        blocks.length > 256 ||
        !blocks.every((h) => typeof h === 'string' && hash.test(h))
      )
        return reject(400);
      const changed = await send(
        'pili_heads' + (version ? '?' + filter + '&version=eq.' + version : ''),
        version ? 'PATCH' : 'POST',
        { profile, blocks, version: version + 1 },
      );
      return changed.length ? Response.json(changed[0]) : reject(409);
    }
    if (!hash.test(id)) return reject(400);
    const path = 'pili_blocks?' + filter + '&id=eq.' + id;
    if (op === 'read') {
      const row = (await send(path + '&select=payload'))[0];
      return row
        ? new Response(new Uint8Array(Buffer.from(row.payload, 'base64')), {
            headers: { 'Cache-Control': 'private, no-store' },
          })
        : reject(404);
    }
    if (op === 'put') {
      const bytes = Buffer.from(await req.arrayBuffer());
      if (bytes.length > 1048576 || createHash('sha256').update(bytes).digest('hex') !== id)
        return reject(400);
      try {
        await send('pili_blocks?select=id', 'POST', {
          profile,
          id,
          payload: bytes.toString('base64'),
        });
      } catch (e) {
        if (!(e instanceof Error && e.message === '409')) throw e;
      }
      return Response.json(true);
    }
    return reject(400);
  } catch (e) {
    return reject(e instanceof Error && e.message === '409' ? 409 : 502);
  }
}
