import { reconcile } from './reconcile';
import { profile } from './profiles';
import { pack, pending, unpack } from './family-pack';
type Head = { version: number; blocks: string[] };
const ancestorKey = 'pili.ancestor.' + profile;
function remember(head: Head) {
  localStorage.setItem(ancestorKey, JSON.stringify(head));
  localStorage.setItem(base, String(head.version));
}
const base = 'pili.base.' + profile;
export const enabled = 'pili.sync.' + profile;
async function call(op: string, id = '', body?: Blob | string) {
  const r = await fetch('/api/family?' + new URLSearchParams({ profile, op, id }), {
    method: 'POST',
    body,
    cache: 'no-store',
  });
  if (!r.ok)
    throw Error(
      r.status === 409
        ? 'Otra versión disponible. Revisa ambas copias.'
        : r.status === 403
          ? 'Autoriza este dispositivo para sincronizar.'
          : 'Nube no disponible. Tu partida sigue en el equipo.',
    );
  return r;
}
async function digest(blob: Blob) {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
}
async function download(head: Head) {
  const parts: Blob[] = [];
  for (const hash of head.blocks) {
    const part = await (await call('read', hash)).blob();
    if ((await digest(part)) !== hash) throw Error('Copia incompleta. Reintenta la descarga.');
    parts.push(part);
  }
  return new Blob(parts);
}
let busy = false;
export async function sync(mode: 'auto' | 'receive' | 'send' = 'auto') {
  if (busy || profile === 'guest') return 'Sincronización ocupada';
  if (!navigator.onLine) return 'Sin conexión · cambios en el equipo';
  busy = true;
  const stamp = localStorage.getItem(pending);
  const current = () =>
    localStorage.getItem(pending) === stamp && localStorage.getItem(enabled) === '1';
  try {
    const head: Head | null = await (await call('head')).json();
    const version = Number(localStorage.getItem(base) ?? 0);
    if (head && head.version !== version && stamp && mode === 'auto') {
      const prior = JSON.parse(localStorage.getItem(ancestorKey) ?? 'null') as Head | null;
      const conflict = 'Conflicto · revisa las dos versiones en Ajustes';
      if (!prior || prior.version !== version || prior.blocks.length > 8 || head.blocks.length > 8)
        return conflict;
      const original = (await unpack(await download(prior))).data;
      const local = await unpack(await pack());
      const remote = (await unpack(await download(head))).data;
      if (local.data.music.length || local.data.scenarios.length || local.data.draftScenario)
        return conflict;
      const merged = reconcile(original, local.data, remote);
      if (!merged || !current()) return conflict;
      Object.assign(local.data, merged);
      await local.restore();
      remember(head);
      localStorage.setItem(pending, crypto.randomUUID());
      location.reload();
      return 'Combinando partidas';
    }
    if (mode === 'receive' || (mode === 'auto' && head && head.version !== version)) {
      if (!head) return 'Sin copia remota';
      const copy = await unpack(await download(head));
      if (!current()) return 'Pendiente';
      if (
        mode === 'receive' &&
        !confirm(
          'Recuperar la versión de la nube con ' +
            copy.data.characters.length +
            ' personajes guardados y ' +
            copy.data.scenarios.length +
            ' escenarios. Se conservará la versión local anterior.',
        )
      )
        return 'Cancelado';
      await copy.restore();
      remember(head);
      localStorage.removeItem(pending);
      location.reload();
      return 'Actualizando';
    }
    if (mode === 'auto' && !stamp && head) return 'Sincronizado';
    if (mode === 'send' && head) {
      if (
        !confirm(
          '¿Guardar una copia de la nube en este dispositivo y sustituir la partida remota por la local?',
        )
      )
        return 'Cancelado';
      saveFile(await download(head), 'anterior');
    }
    const blob = await pack();
    const blocks: string[] = [];
    for (let i = 0; i < blob.size; i += 1048576) {
      if (!current()) return 'Pendiente';
      const part = blob.slice(i, i + 1048576),
        hash = await digest(part);
      if (!head?.blocks.includes(hash)) await call('put', hash, part);
      blocks.push(hash);
    }
    if (!current()) return 'Pendiente';
    const next: Head = await (
      await call('commit', '', JSON.stringify({ version: head?.version ?? 0, blocks }))
    ).json();
    remember(next);
    if (current()) localStorage.removeItem(pending);
    return localStorage.getItem(pending) ? 'Pendiente' : 'Sincronizado';
  } finally {
    busy = false;
  }
}
export function saveFile(blob: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'PiliRun-' + name + '.zip';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
