import { NextResponse, type NextRequest } from 'next/server';
import { authorized, secret } from './lib/family-server';
export function proxy(req: NextRequest) {
  if (!process.env.VERCEL && !process.env.PILIRUN_INVITE) return NextResponse.next();
  if (authorized(req)) return NextResponse.next();
  const enabled = !!secret();
  return new NextResponse(
    `<!doctype html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><title>PiliRun · Familia</title><body style="font:18px system-ui;background:#08312f;color:white;margin:10vh auto;max-width:24rem;padding:24px"><h1>PiliRun</h1><p>Acceso familiar privado</p>${enabled ? '<form method="post" action="/api/invite"><label>Invitación del adulto <input name="invite" type="password" required autocomplete="off" style="padding:14px;width:90%"></label><p><button style="padding:14px">Autorizar este dispositivo</button></p></form>' : 'El acceso todavía no está configurado.'}</body></html>`,
    {
      status: 401,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'X-Robots-Tag': 'noindex',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
      },
    },
  );
}
export const config = { matcher: ['/'] };
