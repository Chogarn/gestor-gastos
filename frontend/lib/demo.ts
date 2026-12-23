"use client";

import { useEffect, useState } from "react";
import { api, type PublicConfig } from "./api";

/** Repositorio del proyecto: el botón "Ver el código" de la portada en modo demo */
export const REPO_URL = "https://github.com/Chogarn/gestor-gastos";

// Una sola petición por carga de página, aunque varios componentes pregunten
let configPromise: Promise<PublicConfig> | null = null;

function fetchConfig() {
  configPromise ??= api
    .config()
    .catch((): PublicConfig => ({ demo: false, registration: "open", contact: null }));
  return configPromise;
}

/** Configuración pública del servidor; `undefined` mientras se pregunta. */
export function usePublicConfig() {
  const [config, setConfig] = useState<PublicConfig | undefined>(undefined);
  useEffect(() => {
    let active = true;
    fetchConfig().then((value) => {
      if (active) setConfig(value);
    });
    return () => {
      active = false;
    };
  }, []);
  return config;
}

/** `true` si el servidor está en modo demo; `undefined` mientras se pregunta. */
export function useDemoMode() {
  return usePublicConfig()?.demo;
}
