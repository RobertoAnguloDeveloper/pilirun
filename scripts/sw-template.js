/* Versioned production shell. User data is never stored in this HTTP cache. */
const CACHE = 'pilirun-shell-v2';
const CORE = [
  '/',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-192.png',
  '/icon-maskable-512.png',
  '/screenshot-wide.png',
  '/screenshot-narrow.png',
  '/assets/rocatech/roca-tech-logo.svg',
  '/assets/rocatech/roca-tech-logo.png',
  '/workers/storage.worker.js',
  '/workers/image.worker.js',
  '/sqlite/index.mjs',
  '/sqlite/sqlite3.wasm',
  '/sqlite/sqlite3-opfs-async-proxy.js',
  // Each worker reads vfs from its own response URL during initialization.
  '/sqlite/sqlite3-opfs-async-proxy.js?vfs=opfs',
  '/sqlite/sqlite3-opfs-async-proxy.js?vfs=opfs-wl',
  // Compressed background music (64 kbps mono MP3, ~1.2 MB each)
  '/assets/bmg/A_Window_Facing_West.mp3',
  '/assets/bmg/Bounding_Through_The_Blooms.mp3',
  '/assets/bmg/Climbing_the_Spire.mp3',
  '/assets/bmg/High_Score_Sprint.mp3',
  '/assets/bmg/Marching_Toward_the_Final_Gate.mp3',
  '/assets/bmg/Showdown_at_the_Clockwork_Spire.mp3',
  '/assets/bmg/Sprint_to_the_Final_Gate.mp3',
  '/assets/bmg/Star_Collector_s_Dash.mp3',
  '/assets/bmg/The_Crown_s_Last_Round.mp3',
  '/assets/bmg/The_Grand_Leap_Upwards.mp3',
  '/assets/bmg/The_Last_Harpsichord.mp3',
  // Optimized character sprites (WebP)
  '/assets/character-sprite-1.webp',
  '/assets/character-sprite-2.webp',
  '/assets/pili-run-0.webp',
  '/assets/pili-run-1.webp',
  '/assets/pili-run-2.webp',
  '/assets/pili-run-3.webp',
  '/assets/pili-run-4.webp',
  '/assets/pili-run-5.webp',
  '/assets/pili-jump-0.webp',
  '/assets/pili-jump-1.webp',
  '/assets/pili-slide-0.webp',
  '/assets/pili-slide-1.webp',
  '/assets/pili-idle-0.webp',
  // AI-generated, optimized production environment and obstacle sprites
  '/assets/generated/obstacle-log.webp',
  '/assets/generated/obstacle-rock.webp',
  '/assets/generated/obstacle-branch.webp',
  '/assets/generated/environment-pine.webp',
  '/assets/generated/environment-oak.webp',
  '/assets/generated/environment-foliage.webp',
  '/assets/generated/environment-spire.webp',
];
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const missing=[];
      const urls=[...new Set(CORE)];
      let completed=0;
      const report=async()=>{const clients=await self.clients?.matchAll({includeUncontrolled:true});for(const client of clients??[])client.postMessage({kind:'pili-download',completed,total:urls.length});};
      for(let i=0;i<urls.length;i+=5){
        await Promise.all(urls.slice(i,i+5).map(async url=>{
          try{
            if(url==='/' || !(await cache.keys?.(url))?.length) await cache.add(url);
            completed++;
          }catch{missing.push(url)}
        }));
        await report();
      }
      if(missing.length) console.warn('PiliRun: offline assets unavailable',missing);
      if(missing.some(url=>url!=='/icon.svg'&&!url.startsWith('/screenshot-')))throw new Error('Descarga incompleta');
      // The first page is already loading before this worker controls it; cache its linked bundles too.
      const shell = await cache.match('/');
      const html = shell ? await shell.text() : '';
      const assets = [
        ...new Set(
          [...html.matchAll(/(?:src|href)="([^" ]+\.(?:js|css))"/g)]
            .map((match) => match[1])
            .filter((path) => path.startsWith('/_next/')),
        ),
      ];
      await Promise.all(assets.filter(url=>!urls.includes(url)).map(url=>cache.add(url)));
      // Activate only after the new offline shell is complete. Installed windows
      // can otherwise keep an older worker waiting indefinitely.
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('pilirun-shell-') && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('message',event=>{
  if(event.data!=='pili-check'&&event.data!=='pili-repair')return;
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    const keys=new Set((await cache.keys()).map(r=>r.url));
    if(event.data==='pili-repair'){
      for(const url of new Set(CORE)){
        const href=new URL(url,self.location.origin).href;
        if(keys.has(href))continue;
        try{await cache.add(url);keys.add(href)}catch{/* readiness check reports remaining gaps */}
      }
    }
    const ready=CORE.every(url=>url==='/icon.svg'||url.startsWith('/screenshot-')||keys.has(new URL(url,self.location.origin).href));
    event.source?.postMessage({kind:'pili-check',ready});
  })());
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api/') || url.origin !== self.location.origin || event.request.method !== 'GET') return;
  // Do not mix React Server Component payloads into the document cache.
  if (url.searchParams.has('_rsc') || event.request.headers.get('RSC')) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (event.request.mode === 'navigate') {
        if(url.pathname!=='/')return fetch(event.request);
        try {
          // Keep the server response authoritative, including an expired invitation.
          return await fetch(event.request, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
        } catch (error) {
          const offline = await cache.match('/');
          if (!offline) throw error;
          return offline;
        }
      }
      const ignoreSearch = url.pathname.startsWith('/_next/static/');
      const cached = await cache.match(event.request, {ignoreSearch});
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response.ok && (url.pathname.startsWith('/_next/static/') || CORE.includes(url.pathname)))
        await cache.put(event.request, response.clone());
      return response;
    })(),
  );
});
