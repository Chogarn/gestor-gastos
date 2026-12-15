"use client";

import { useEffect, useState } from "react";
import { api } from "./api";

/** Repositorio del proyecto: el botón "Ver el código" de la portada en modo demo */
export const REPO_URL = "https://github.com/Chogarn/gestor-gastos";

// Una sola petición por carga de página, aunque varios componentes pregunten
let configPromise: Promise<boolean> | null = null;

function fetchDemoMode() {
  configPromise ??= api
    .config()
    .then((c) => c.demo)
    .catch(() => false);
  return configPromise;
}

/** `true` si el servidor está en modo demo; `undefined` mientras se pregunta. */
export function useDemoMode() {
  const [demo, setDemo] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    let active = true;
    fetchDemoMode().then((value) => {
      if (active) setDemo(value);
    });
    return () => {
      active = false;
    };
  }, []);
  return demo;
}
