// Service worker : l'app s'ouvre tout de suite depuis le téléphone, même sans réseau, puis se met à jour en fond.
// - La page : toujours prise en ligne d'abord (une version cassée gardée en cache bloquait l'app), le cache seulement
//   sans réseau ou si le réseau traîne plus de 3 s.
// - Les données (e.json, dex-fr.json) : en ligne d'abord comme la page (un fichier gardé trop longtemps sur l'iPhone
//   privait l'app de la rareté), le cache seulement sans réseau ou si le réseau traîne.
// - Les icônes et les polices : servies depuis le cache, rafraîchies en arrière-plan.
// - Le serveur des cartes (Supabase) : jamais mis en cache, l'app garde déjà la dernière liste de son côté.
// - Les images de cartes et les sprites Pokémon : gardés ici pour toujours (elles ne changent jamais). Le cache du navigateur ne suffit pas :
//   sur iPhone, l'app d'écran d'accueil a le sien, petit et souvent vidé, d'où des photos retéléchargées à chaque ouverture.
// Noms à part : mes-cartes est servie sur la même origine et ses caches ne doivent pas être touchés.
const CACHE = 'maxstock-v3', IMG = 'maxstock-img';
const SHELL = ['./', 'index.html', 'icon-180.png', 'icon-96.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest', 'ed1.png', 'e.json', 'dex-fr.json', 'fonts/vt323.woff2', 'fonts/press-start-2p.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('maxstock-') && k !== CACHE && k !== IMG).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Réponse du cache tout de suite ; la version du réseau remplace celle du cache pour la prochaine fois.
async function staleWhileRevalidate(e, key) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(key, { ignoreSearch: true });
  const net = fetch(e.request).then(r => { if (r.ok) cache.put(key, r.clone()); return r; });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}
// Réseau d'abord, en contournant le cache HTTP (GitHub le garde 10 min) ; le cache seulement si le réseau échoue ou traîne.
async function networkFirst(e, key) {
  const cache = await caches.open(CACHE);
  const net = fetch(e.request.url, { cache: 'no-cache' }).then(r => { if (r.ok) cache.put(key, r.clone()); return r; });
  const slow = new Promise(res => setTimeout(res, 3000));
  try {
    const r = await Promise.race([net, slow]);
    if (r) return r;
  } catch (err) {}
  const hit = await cache.match(key, { ignoreSearch: true });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}

// shortcut: aucune limite de taille (≈ 20 Ko par carte, quelques Mo au total), à purger si le cache grossit trop.
async function cacheFirst(req) {
  const cache = await caches.open(IMG);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  // En cors (TCGdex l'autorise) : réponse lisible, donc vérifiable et pas comptée comme opaque dans le quota.
  const r = await fetch(req.url, { mode: 'cors' });
  if (r.ok) cache.put(req.url, r.clone());
  return r;
}

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  const scope = new URL(self.registration.scope);
  if (url.origin === scope.origin && url.pathname.startsWith(scope.pathname)) {
    // Toutes les adresses de la page (avec #k=…, ?r=…) partagent la même entrée.
    const isPage = req.mode === 'navigate' || url.pathname === scope.pathname || url.pathname.endsWith('/index.html');
    const key = isPage ? scope.pathname : url.pathname;
    return e.respondWith(isPage || url.pathname.endsWith('.json') ? networkFirst(e, key) : staleWhileRevalidate(e, key));
  }
  // Sprites Pokémon (PokeAPI sur GitHub) : eux aussi ne changent jamais.
  if (url.hostname === 'raw.githubusercontent.com' && url.pathname.startsWith('/PokeAPI/sprites/')) return e.respondWith(cacheFirst(req).catch(() => fetch(req)));
  if (url.hostname === 'assets.tcgdex.net') return e.respondWith(cacheFirst(req).catch(() => fetch(req)));
});
