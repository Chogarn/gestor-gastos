import { useSyncExternalStore } from "react";

/** Evento de Chrome/Edge que permite abrir la instalación desde un botón (no está en lib.dom). */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

declare global {
  interface Window {
    /** Lo guarda el script de app/layout.tsx: puede llegar antes de que React hidrate */
    installPrompt?: InstallPromptEvent | null;
  }
}

const STANDALONE = "(display-mode: standalone)";
let installed = false;

function subscribe(callback: () => void) {
  const onInstalled = () => {
    installed = true;
    window.installPrompt = null;
    callback();
  };
  const media = window.matchMedia(STANDALONE);
  window.addEventListener("appinstalled", onInstalled);
  media.addEventListener("change", callback);
  return () => {
    window.removeEventListener("appinstalled", onInstalled);
    media.removeEventListener("change", callback);
  };
}

function canOffer() {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return !installed && !iosStandalone && !window.matchMedia(STANDALONE).matches;
}

/** Si tiene sentido ofrecer la instalación: falso dentro de la app ya instalada. */
export function useCanInstall() {
  return useSyncExternalStore(subscribe, canOffer, () => false);
}

/**
 * Abre la instalación del navegador. Devuelve false si no hay cómo (Safari, Firefox, o Chrome
 * cuando todavía no la ofreció): ahí hay que mostrar los pasos.
 */
export async function promptInstall() {
  const event = window.installPrompt;
  if (!event) return false;
  window.installPrompt = null; // cada aviso sirve una sola vez
  try {
    await event.prompt();
    return true;
  } catch {
    return false;
  }
}

export type Platform = "ios" | "android" | "desktop";

export function getPlatform(): Platform {
  const ua = navigator.userAgent;
  // El iPad se presenta como una Mac, pero con pantalla táctil
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) {
    return "ios";
  }
  return /Android/.test(ua) ? "android" : "desktop";
}
