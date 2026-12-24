// Service worker do app. Para publicar uma atualização: aumente CACHE_VERSION.
// Shell do app: cache com a lista ASSETS (tests/js/assets.test.js confere que ela está completa).
// Navegação (index.html): rede primeiro, com cache de reserva offline. Demais arquivos do shell: cache-first.
// Prints (api/prints/<id>/arquivo) e arquivos do Baú (api/bau/arquivos/<id>): cache-first, só respostas ok. Demais chamadas à API: sempre rede.
const CACHE_VERSION = 'v29';
const CACHE = `estudo-${CACHE_VERSION}`;
const CACHE_PRINTS = 'estudo-prints-v1';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/base.css',
  './css/telas.css',
  './css/materia.css',
  './css/bau.css',
  './css/revisao.css',
  './js/app.js',
  './js/boot.js',
  './js/dados/api.js',
  './js/dados/db.js',
  './js/dados/sync.js',
  './js/logica/agenda.js',
  './js/logica/anexos.js',
  './js/logica/bau-detectar.js',
  './js/logica/bau-logica.js',
  './js/logica/busca.js',
  './js/logica/busca-docs.js',
  './js/logica/gerar-revisao.js',
  './js/logica/revisao.js',
  './js/logica/imagem.js',
  './js/logica/marcacao.js',
  './js/logica/sequencia.js',
  './js/logica/uuid.js',
  './js/telas/assunto.js',
  './js/telas/bau-cartao.js',
  './js/telas/bau-categorias.js',
  './js/telas/bau.js',
  './js/telas/busca.js',
  './js/telas/inicio-dados.js',
  './js/telas/inicio.js',
  './js/telas/materias-gerenciar.js',
  './js/telas/login.js',
  './js/telas/materia.js',
  './js/telas/revisao.js',
  './js/ui/aviso.js',
  './js/ui/conta.js',
  './js/ui/efeitos.js',
  './js/ui/revelacao.js',
  './js/ui/dom.js',
  './js/ui/pilha.js',
  './js/ui/visualizador.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

// Caminho termina em /api/prints/<id>/arquivo (funciona em subpasta também).
const PRINT_ARQUIVO = /\/api\/prints\/[^/]+\/arquivo$/;
// Arquivos do Baú: /api/bau/arquivos/<id>. Abrir um PDF em nova aba é navegação: este teste vem antes dela.
const BAU_ARQUIVO = /\/api\/bau\/arquivos\/[^/]+$/;
const PRINT_ARQUIVO_OK = (caminho) => PRINT_ARQUIVO.test(caminho) || BAU_ARQUIVO.test(caminho);

// Sem skipWaiting: a versão nova só assume com o app fechado, para a tela aberta não misturar CSS antigo com JS novo.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(ASSETS.map((a) => new Request(a, { cache: 'reload' }))))
  );
});

self.addEventListener('activate', (event) => {
  const manter = new Set([CACHE, CACHE_PRINTS]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('estudo-') && !manter.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (PRINT_ARQUIVO_OK(url.pathname)) {
    event.respondWith(cacheSoPrint(req));
    return;
  }
  // Demais chamadas à API não passam pelo cache: sem respondWith, o navegador segue normal.
  if (url.pathname.includes('/api/')) return;

  // Navegação (index.html) vai primeiro à rede: um deploy aparece sem trocar CACHE_VERSION. Offline, usa o cache.
  if (req.mode === 'navigate') {
    event.respondWith(navegacaoRedePrimeiro(req));
    return;
  }

  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).catch(() => Response.error())),
  );
});

async function navegacaoRedePrimeiro(req) {
  try {
    const resposta = await fetch(req);
    if (resposta.ok) {
      caches.open(CACHE).then((c) => c.put('./index.html', resposta.clone())).catch(() => {});
    }
    return resposta;
  } catch {
    return (await caches.match('./index.html')) ?? Response.error();
  }
}

async function cacheSoPrint(req) {
  const cache = await caches.open(CACHE_PRINTS);
  const hit = await cache.match(req);
  if (hit) return hit;
  const resposta = await fetch(req);
  if (resposta.ok) cache.put(req, resposta.clone());
  return resposta;
}
