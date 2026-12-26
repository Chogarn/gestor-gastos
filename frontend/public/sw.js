// Service worker mínimo: si no hay conexión al abrir una página, muestra /offline.html.
// A propósito no guarda nada más: ni páginas ni respuestas de /api. Son datos de dinero y no
// deben quedar en el equipo (ni verse después de cerrar sesión o tras publicar otra versión).

// Cambiar el número al modificar offline.html, para que se vuelva a descargar
const CACHE = "offline-v1";
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  // Solo abrir páginas; el resto (API, scripts, imágenes) va directo a la red
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE_URL)));
});
