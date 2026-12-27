import { useEffect, useState } from 'react';
import { profile, profiles } from '../lib/profiles';
import { localStore } from '../lib/storage';
import { pack, pending, unpack } from '../lib/family-pack';
import { enabled, sync, saveFile } from '../lib/sync';
export function useFamilySync(active: boolean) {
  const [message, set] = useState('');
  const [on, toggle] = useState(false);
  useEffect(() => toggleState(), []);
  function toggleState() {
    toggle(profile !== 'guest' && localStorage.getItem(enabled) === '1');
  }
  async function run(mode: 'auto' | 'send' | 'receive' = 'auto') {
    set('Sincronizando…');
    try {
      set(await sync(mode));
    } catch (e) {
      set(e instanceof Error ? e.message : 'No se pudo sincronizar');
    }
  }
  useEffect(() => {
    if (!active || !on) return;
    let timer = 0;
    const schedule = () => {
      set('Pendiente');
      clearTimeout(timer);
      timer = window.setTimeout(() => void run(), 1800);
    };
    schedule();
    window.addEventListener('online', schedule);
    window.addEventListener('pili-change', schedule);
    window.addEventListener('focus', schedule);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('online', schedule);
      window.removeEventListener('pili-change', schedule);
      window.removeEventListener('focus', schedule);
    };
  }, [active, on]);
  return {
    on,
    message,
    run,
    change: (value: boolean) => {
      localStorage.setItem(enabled, value ? '1' : '0');
      toggleState();
      set(value ? 'Pendiente' : 'Solo en el equipo');
    },
  };
}
export function Family({ state }: { state: ReturnType<typeof useFamilySync> }) {
  const [notice, set] = useState('');
  const [busy, lock] = useState(false);
  async function work(fn: () => Promise<void>) {
    lock(true);
    set('');
    try {
      await fn();
    } catch (e) {
      set(e instanceof Error ? e.message : 'Error de copia');
    } finally {
      lock(false);
    }
  }
  return (
    <fieldset disabled={busy} className="panel family-panel">
      <legend>Familia · {profiles[profile]}</legend>
      <label>
        Perfil en este equipo
        <select
          value={profile}
          onChange={(e) => {
            const next = e.target.value;
            void work(async () => {
              await new Promise((r) => setTimeout(r, 240));
              await localStore.init();
              localStorage.setItem('pili.profile', next);
              location.reload();
            });
          }}
        >
          {Object.entries(profiles).map(([id, label]) => (
            <option value={id} key={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <p>
        Usa estos perfiles solo en equipos de confianza. Cada perfil guarda su partida por separado.
      </p>
      {profile !== 'guest' && (
        <label>
          <input
            type="checkbox"
            checked={state.on}
            onChange={(e) => state.change(e.target.checked)}
          />{' '}
          Sincronizar con la cuenta familiar, incluidas fotos y música
        </label>
      )}
      {state.on && (
        <div>
          <button onClick={() => void state.run()}>Sincronizar</button>
          <button onClick={() => void state.run('receive')}>Recuperar de la nube</button>
          <button onClick={() => void state.run('send')}>Usar copia local</button>
        </div>
      )}
      <p role="status">{state.message}</p>
      <button onClick={() => void work(async () => saveFile(await pack(), profile))}>
        Exportar copia privada
      </button>
      <label>
        Recuperar copia de PiliRun
        <input
          type="file"
          accept=".zip"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            void work(async () => {
              const copy = await unpack(file);
              if (
                !confirm(
                  '¿Recuperar ' +
                    copy.data.characters.length +
                    ' personajes guardados, ' +
                    copy.data.scenarios.length +
                    ' escenarios y ' +
                    copy.data.runs.length +
                    ' carreras? La copia anterior quedará en este equipo.',
                )
              )
                return;
              await copy.restore();
              localStorage.setItem(pending, crypto.randomUUID());
              location.reload();
            });
          }}
        />
      </label>
      {localStorage.getItem('pili.previous.' + profile) !== null && (
        <button
          onClick={() => {
            if (!confirm('¿Volver a la partida anterior de este dispositivo?')) return;
            const key = 'pili.slot.' + profile,
              prev = 'pili.previous.' + profile,
              old = localStorage.getItem(key) ?? '';
            localStorage.setItem(key, localStorage.getItem(prev) ?? '');
            localStorage.setItem(prev, old);
            localStorage.setItem(pending, crypto.randomUUID());
            location.reload();
          }}
        >
          Volver a la versión anterior
        </button>
      )}
      <p>Guarda el ZIP en privado. Puede contener fotografías familiares y audio.</p>
      <p role="alert">{notice}</p>
    </fieldset>
  );
}
