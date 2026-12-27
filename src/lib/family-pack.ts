import { localStore, LocalStore } from './storage';
import { profile, space } from './profiles';
import { BUILTIN_MUSIC } from './builtin-music';
import type { SavedData, ScenarioAsset } from './types';
import { validateScenario } from './scenario';
import { WORLDS } from './worlds';
export const pending = 'pili.pending.' + profile;
type Pack = { format: 'pili-1'; data: SavedData; assets: Omit<ScenarioAsset, 'bytes'>[] };
export async function pack() {
  const { default: Zip } = await import('jszip');
  const zip = new Zip();
  const { data } = await localStore.init();
  data.music = data.music.filter((track) => !BUILTIN_MUSIC.some((t) => t.id === track.id));
  const assets: Pack['assets'] = [];
  const ids = new Set(data.scenarios.map((s) => s.id));
  if (data.draftScenario) ids.add(data.draftScenario.id);
  const file = (i: string, b: Blob | ArrayBuffer | string) =>
    zip.file(i, b, { date: new Date(2000, 0, 1) });
  for (const scenarioId of ids) {
    for (const { bytes, ...meta } of await localStore.request<ScenarioAsset[]>({
      action: 'scenario-assets-get',
      scenarioId,
    })) {
      file('image' + assets.length, bytes);
      assets.push(meta);
    }
  }
  for (const [i, t] of data.music.entries())
    file('audio' + i, await localStore.request<Blob>({ action: 'music-get', id: t.id }));
  file('data.json', JSON.stringify({ format: 'pili-1', data, assets }));
  return zip.generateAsync({ type: 'blob', compression: 'STORE' });
}
export async function unpack(blob: Blob) {
  if (blob.size > 256 * 1024 ** 2) throw Error('La copia supera 256 MB.');
  const { default: Zip } = await import('jszip');
  const zip = await Zip.loadAsync(blob, { createFolders: false });
  const files = Object.values(zip.files);
  if (
    files.reduce(
      (sum, f) =>
        sum + (f as unknown as { _data: { uncompressedSize: number } })._data.uncompressedSize,
      0,
    ) >
      256 * 1024 ** 2 ||
    files.length > 3000 ||
    files.some((entry) => {
      const d = (
        entry as unknown as {
          _data: {
            compressedSize: number;
            uncompressedSize: number;
            compression: { magic: string };
          };
        }
      )._data;
      return (
        d.compression.magic !== '\x00\x00' ||
        d.uncompressedSize !== d.compressedSize ||
        d.uncompressedSize > 104857600
      );
    })
  )
    throw Error('Copia no compatible');
  const raw = await zip.file('data.json')?.async('text');
  if (!raw) throw Error('Falta la partida');
  const { data, format, assets } = JSON.parse(raw) as Pack;
  if (
    format !== 'pili-1' ||
    !data.preferences ||
    ![data.characters, data.scenarios, data.tracks, data.music, data.runs, assets].every(
      Array.isArray,
    )
  )
    throw Error('Copia desconocida');
  for (const c of data.characters) {
    if (
      typeof c.id !== 'string' ||
      !c.name ||
      [c.image, ...Object.values(c.frames ?? {}).flat()].some(
        (url) =>
          url && !/^(\/assets\/[\w.%-]+|data:image\/(png|webp|jpeg|svg\+xml)[;,])/i.test(url),
      )
    )
      throw Error('Personaje no válido');
  }
  if (data.tracks.some((t) => !Object.hasOwn(WORLDS, t.world) || !Array.isArray(t.items)))
    throw Error('Pista no válida');
  for (const s of [...data.scenarios, ...(data.draftScenario ? [data.draftScenario] : [])]) {
    const error = validateScenario(s);
    if (error) throw Error(error);
  }
  return {
    data,
    restore: async () => {
      const id = crypto.randomUUID(),
        staging = new LocalStore(space + '-' + id, true);
      const before = localStorage.getItem(pending);
      try {
        await staging.init();
        for (const collection of ['characters', 'tracks', 'runs'] as const)
          for (const value of data[collection])
            await staging.request({ action: 'save', collection, id: value.id, value });
        for (const [i, track] of data.music.entries())
          await staging.request({
            action: 'music-put',
            track,
            bytes: await zip.file('audio' + i)!.async('arraybuffer'),
          });
        const asset = async (i: number) => ({
          ...assets[i],
          bytes: await zip.file('image' + i)!.async('arraybuffer'),
        });
        for (const scenario of data.scenarios) {
          const list: ScenarioAsset[] = [];
          for (const [i, a] of assets.entries())
            if (a.scenarioId === scenario.id) list.push(await asset(i));
          await staging.request({ action: 'scenario-save', scenario, assets: list });
        }
        if (data.draftScenario) {
          for (const [i, a] of assets.entries())
            if (a.scenarioId === data.draftScenario.id)
              await staging.request({ action: 'scenario-asset-put', asset: await asset(i) });
          await staging.request({ action: 'scenario-draft-save', scenario: data.draftScenario });
        }
        await staging.request({
          action: 'save',
          collection: 'preferences',
          id: 'settings',
          value: data.preferences,
        });
        if (data.levelProgress)
          await staging.request({
            action: 'save',
            collection: 'preferences',
            id: 'level_progress',
            value: data.levelProgress,
          });
        const restored = (await staging.init()).data;
        for (const key of ['characters', 'scenarios', 'runs', 'tracks'] as const)
          if (restored[key].length !== data[key].length) throw Error('Copia incompleta');
        if (localStorage.getItem(pending) !== before)
          throw Error('La partida cambió. Vuelve a intentarlo.');
        const key = 'pili.slot.' + profile;
        localStorage.setItem('pili.previous.' + profile, localStorage.getItem(key) ?? '');
        localStorage.setItem(key, id);
      } finally {
        staging.dispose();
      }
    },
  };
}
