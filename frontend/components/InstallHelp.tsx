"use client";

import { createPortal } from "react-dom";
import { type Platform, getPlatform } from "@/lib/install";
import Modal from "./Modal";

const STEPS: Record<Platform, string[]> = {
  ios: [
    "Abre esta página en Safari.",
    "Toca el botón Compartir (el cuadrado con una flecha hacia arriba).",
    "Elige «Agregar a inicio» y confirma con «Agregar».",
  ],
  android: [
    "Abre el menú ⋮ del navegador.",
    "Elige «Instalar app» o «Agregar a la pantalla de inicio».",
    "Confirma la instalación.",
  ],
  desktop: [
    "Abre esta página en Chrome o Edge.",
    "Busca el ícono de instalar a la derecha de la barra de direcciones, o la opción «Instalar» en el menú del navegador.",
    "Confirma la instalación.",
  ],
};

/** Pasos para instalar la app a mano, cuando el navegador no deja hacerlo desde un botón. */
export default function InstallHelp({ onClose }: { onClose: () => void }) {
  // En el body: dentro del encabezado quedaría atrapado en su capa
  return createPortal(
    <Modal title="Instalar la app" onClose={onClose}>
      <ol className="list-decimal space-y-2 pl-5 text-sm">
        {STEPS[getPlatform()].map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <button
        type="button"
        autoFocus
        onClick={onClose}
        className="mt-5 w-full rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
      >
        Entendido
      </button>
    </Modal>,
    document.body,
  );
}
