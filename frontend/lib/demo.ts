"use client";

import { useEffect, useState } from "react";
import { api, type PublicConfig } from "./api";

/** Repositorio del proyecto: contacto de la página de privacidad cuando no hay correo */
export const REPO_URL = "https://github.com/Chogarn/gestor-gastos";

// Una sola petición por carga de página, aunque varios componentes pregunten
let configPromise: Promise<PublicConfig> | null = null;

function fetchConfig() {
  configPromise ??= api
    .config()
    .catch((): PublicConfig => ({ demo: false, registration: "open", contact: null, owner: null }));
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
