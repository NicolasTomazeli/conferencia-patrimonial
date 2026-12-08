// Service worker: permite abrir o app sem internet.
// Estratégia: tenta a rede primeiro (para receber atualizações) e cai no cache se estiver offline.
const CACHE = 'conferencia-v17';
const ARQUIVOS = [
  './', './index.html', './app.js', './comum.js', './estilo.css',
  './painel.html', './painel.js',
  './lib/xlsx.full.min.js', './lib/zxing-reader.js', './lib/zxing_reader.wasm', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png',
  './fontes/barlow-latin-400-normal.woff2', './fontes/barlow-latin-500-normal.woff2',
  './fontes/barlow-latin-600-normal.woff2', './fontes/barlow-latin-700-normal.woff2',
  './fontes/barlow-semi-condensed-latin-600-normal.woff2', './fontes/barlow-semi-condensed-latin-700-normal.woff2'
];

self.addEventListener('install', ev => {
  // "reload": busca sempre no servidor, sem passar pelo cache comum do navegador
  ev.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', ev => {
  ev.waitUntil(
    caches.keys()
      .then(nomes => Promise.all(nomes.filter(n => n !== CACHE).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', ev => {
  if (ev.request.method !== 'GET') return;
  const url = new URL(ev.request.url);
  // o app não usa nada de fora; qualquer outro endereço não passa pelo cache
  if (url.origin !== self.location.origin) return;
  ev.respondWith(
    // "no-cache": confere com o servidor a cada vez, para nunca misturar arquivos de versões diferentes
    fetch(ev.request.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then(resp => {
        if (resp.ok) {
          const copia = resp.clone();
          caches.open(CACHE).then(c => c.put(ev.request, copia));
        }
        return resp;
      })
      .catch(() => caches.match(ev.request, { ignoreSearch: true }))
  );
});
