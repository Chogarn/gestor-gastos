"use client";

import { useEffect } from "react";

/** Registra public/sw.js, que solo sirve para mostrar /offline.html cuando no hay conexión. */
export default function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    // Si falla, la app anda igual: solo falta el aviso propio de "Sin conexión"
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
  }, []);
  return null;
}
