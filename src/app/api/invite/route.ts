import { NextResponse, type NextRequest } from 'next/server';
import { cookieName, deviceToken, equal, secret } from '@/lib/family-server';
export async function POST(req: NextRequest) {
  const key = secret();
  if (
    !key ||
    req.headers.get('origin') !== req.nextUrl.origin ||
    Number(req.headers.get('content-length')) > 2048
  )
    return new Response(null, { status: 403 });
  const value = (await req.formData()).get('invite');
  if (typeof value !== 'string' || !equal(value, key))
    return new Response('Invitación incorrecta. Vuelve atrás para reintentar.', { status: 403 });
  const response = NextResponse.redirect(new URL('/', req.url), 303);
  const maxAge = 90 * 86400;
  response.cookies.set(cookieName, deviceToken(Date.now() + maxAge * 1000), {
    httpOnly: true,
    secure: req.nextUrl.protocol === 'https:',
    sameSite: 'strict',
    maxAge,
    path: '/',
  });
  return response;
}
