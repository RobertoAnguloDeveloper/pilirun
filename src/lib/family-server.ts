import { createHmac, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
export const cookieName = 'pili-device';
export function secret() {
  const key = process.env.PILIRUN_INVITE;
  return key && key.length >= 32 ? key : null;
}
export function deviceToken(expiry: number) {
  return (
    expiry +
    '.' +
    createHmac('sha256', secret()!)
      .update('pili-device:' + expiry)
      .digest('hex')
  );
}
export function equal(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function authorized(request: NextRequest) {
  const token = request.cookies.get(cookieName)?.value ?? '';
  const expiry = Number(token.split('.')[0]);
  return (
    !!secret() &&
    Number.isSafeInteger(expiry) &&
    expiry > Date.now() &&
    equal(token, deviceToken(expiry))
  );
}
