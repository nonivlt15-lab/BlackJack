/* Garde le jeu sur le téléphone : il s'ouvre tout de suite, même sans connexion.
   À chaque ouverture, les fichiers en ligne sont relus en arrière-plan. S'ils arrivent tous, ils remplacent
   les anciens d'un coup et servent à l'ouverture suivante. S'il en manque un, rien ne change. */
const CACHE = 'blackjack-2';
const FICHIERS = ['./', 'style.css', 'regles.js', 'jeu.js', 'manifest.webmanifest', 'icone-192.png'];

async function rafraichir(cache) {
  const reponses = await Promise.all(FICHIERS.map((f) => fetch(f, { cache })));
  if (!reponses.every((r) => r.ok)) throw new Error('Il manque un fichier');
  const garde = await caches.open(CACHE);
  await Promise.all(FICHIERS.map((f, i) => garde.put(f, aRelire(reponses[i]))));
}

/* Sans cette étiquette, le navigateur garderait dix minutes ses propres copies et pourrait mélanger deux versions. */
function aRelire(reponse) {
  const etiquettes = new Headers(reponse.headers);
  etiquettes.set('cache-control', 'no-cache');
  return new Response(reponse.body, { headers: etiquettes });
}

self.addEventListener('install', (e) => e.waitUntil(rafraichir('reload').then(() => self.skipWaiting())));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const nom of await caches.keys()) if (nom.startsWith('blackjack-') && nom !== CACHE) await caches.delete(nom);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const page = e.request.mode === 'navigate';
  if (page) e.waitUntil(rafraichir('no-cache').catch(() => {})); // sans connexion, on garde ce qu'on a
  e.respondWith((async () => (await (await caches.open(CACHE)).match(page ? './' : e.request, { ignoreSearch: true })) ?? fetch(e.request))());
});
