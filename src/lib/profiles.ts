export const profiles = {
  home: 'Familia',
  star: 'Estrella · Premium de prueba',
  guest: 'Invitado local',
};
export type Profile = keyof typeof profiles;
function selected(): Profile {
  if (typeof window === 'undefined') return 'home';
  let key: string | null = null;
  try {
    key = localStorage.getItem('pili.profile');
  } catch {
    return 'home';
  }
  return key === 'guest' || key === 'star' ? key : 'home';
}
export const profile = selected();
export const space = profile === 'home' ? '' : '-' + profile;
export function storageName() {
  let suffix: string | null = null;
  try {
    if (typeof window !== 'undefined') suffix = localStorage.getItem('pili.slot.' + profile);
  } catch {
    return space;
  }
  return space + (suffix && /^[a-f0-9-]{36}$/.test(suffix) ? '-' + suffix : '');
}
export const slot = storageName();
export function workerScope() {
  const name = (self as unknown as { name: string }).name;
  return /^-(star|guest|[0-9a-f-]{36})(-[0-9a-f-]{36})?$/.test(name) ? name : '';
}
export type Access = 'family' | 'trial' | 'free' | 'premium';
export function hasAccess(access: Access, kind: 'campaign' | 'basic' | 'extra', index = 0) {
  if (access !== 'free') return true;
  return kind === 'basic' || (kind === 'campaign' && index >= 0 && index < 3);
}
export const entitlement: Access = profile === 'star' ? 'trial' : 'family';
