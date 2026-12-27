import { useEffect, useState } from 'react';
export function OfflineStatus() {
  const [status, set] = useState('Preparando descarga…');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      set('Sin modo offline en este navegador');
      return;
    }
    const sw = navigator.serviceWorker;
    let active = true;
    const check = () => sw.controller?.postMessage('pili-check');
    const message = (e: MessageEvent) => {
      if (e.data?.kind === 'pili-check')
        set(e.data.ready ? 'Juego listo sin conexión' : 'Descarga incompleta · reintentar');
      if (e.data?.kind === 'pili-download')
        set('Preparando ' + Math.floor((e.data.completed / e.data.total) * 100) + ' %');
    };
    sw.addEventListener('message', message);
    sw.addEventListener('controllerchange', check);
    const watch = (w: ServiceWorker | null) =>
      w?.addEventListener('statechange', () => {
        if (!active) return;
        if (w.state === 'redundant') set('Descarga interrumpida · reintentar');
        if (w.state === 'installed') set('Actualización lista · cierra y vuelve a abrir');
        if (w.state === 'activated') check();
      });
    check();
    sw.register('/sw.js', { updateViaCache: 'none' })
      .then(async (reg) => {
        if (!active) return;
        reg.onupdatefound = () => watch(reg.installing);
        watch(reg.installing);
        check();
        if (attempt) {
          sw.controller?.postMessage('pili-repair');
          await reg.update();
        }
      })
      .catch(() => {
        if (active) {
          if (sw.controller) check();
          else set('Descarga interrumpida · reintentar');
        }
      });
    return () => {
      active = false;
      sw.removeEventListener('message', message);
      sw.removeEventListener('controllerchange', check);
    };
  }, [attempt]);
  if (process.env.NODE_ENV !== 'production') return null;
  return (
    <div role="status" style={{ fontSize: 13, color: '#fff', textShadow: '0 1px 4px #001' }}>
      {' '}
      {status.includes('reintentar') ? (
        <button className="story-open" onClick={() => retry((n) => n + 1)}>
          {status}
        </button>
      ) : (
        status
      )}
    </div>
  );
}
