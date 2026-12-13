"use client";

import { useEffect, useId, useRef, useState } from "react";

/** Sugerencias del selector: emoji y nombre (para el lector de pantalla y el tooltip) */
const EMOJIS: [string, string][] = [
  ["🍔", "Comida"],
  ["🛒", "Supermercado"],
  ["☕", "Café"],
  ["🍕", "Delivery"],
  ["🚌", "Transporte"],
  ["🚗", "Auto"],
  ["⛽", "Combustible"],
  ["🏠", "Hogar"],
  ["💡", "Servicios"],
  ["📱", "Teléfono"],
  ["🌐", "Internet"],
  ["🎬", "Ocio"],
  ["🎮", "Juegos"],
  ["📚", "Educación"],
  ["💊", "Salud"],
  ["🏋️", "Deporte"],
  ["👕", "Ropa"],
  ["✂️", "Peluquería"],
  ["🐶", "Mascotas"],
  ["👶", "Hijos"],
  ["🎁", "Regalos"],
  ["✈️", "Viajes"],
  ["🔧", "Arreglos"],
  ["🧾", "Impuestos"],
  ["💳", "Tarjeta"],
  ["🏦", "Banco"],
  ["📦", "Otros"],
  ["💼", "Trabajo"],
  ["💻", "Freelance"],
  ["📈", "Inversiones"],
  ["💰", "Ahorro"],
  ["💵", "Efectivo"],
  ["🎉", "Fiestas"],
  ["❤️", "Donaciones"],
  ["🏖️", "Vacaciones"],
];

type Props = {
  value: string | null;
  onChange: (icon: string | null) => void;
  /** Para el nombre accesible del botón (ej. "Ícono de Comida") */
  label: string;
  /** Tamaño del botón: "sm" dentro de las píldoras de categoría */
  size?: "sm" | "md";
};

/**
 * Botón con el emoji elegido que abre una grilla de sugerencias (más "Sin ícono"). Se
 * cierra al elegir, con Escape o al hacer clic afuera, y devuelve el foco al botón.
 */
export default function EmojiPicker({ value, onChange, label, size = "md" }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const gridId = useId();

  useEffect(() => {
    if (!open) return;
    // El primer botón de la grilla toma el foco para poder elegir con el teclado
    rootRef.current?.querySelector<HTMLButtonElement>("[data-emoji]")?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Que no cierre también el diálogo de abajo, si lo hay
        e.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  function pick(icon: string | null) {
    onChange(icon);
    setOpen(false);
    buttonRef.current?.focus();
  }

  const box =
    size === "sm"
      ? "size-7 rounded-full text-base"
      : "size-9 rounded-md border border-zinc-300 text-lg dark:border-zinc-700";

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`${label}: ${value ?? "sin ícono"}. Elegir ícono`}
        aria-expanded={open}
        aria-controls={open ? gridId : undefined}
        title="Elegir ícono"
        className={`flex items-center justify-center hover:bg-zinc-200/70 dark:hover:bg-zinc-800 ${box}`}
      >
        {value ?? (
          <span aria-hidden="true" className="text-sm text-zinc-400">
            ☺
          </span>
        )}
      </button>
      {open && (
        <div
          id={gridId}
          role="group"
          aria-label="Íconos"
          className="absolute top-full left-0 z-20 mt-1 w-64 rounded-xl border border-zinc-200 bg-background p-2 shadow-lg motion-safe:animate-dialog-in dark:border-zinc-800"
        >
          <div className="grid grid-cols-7 gap-1">
            {EMOJIS.map(([emoji, name]) => (
              <button
                key={emoji}
                type="button"
                data-emoji
                onClick={() => pick(emoji)}
                aria-label={name}
                aria-pressed={value === emoji}
                title={name}
                className={`flex size-8 items-center justify-center rounded-md text-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 ${
                  value === emoji ? "bg-emerald-50 ring-1 ring-emerald-500 dark:bg-emerald-950/40" : ""
                }`}
              >
                {emoji}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => pick(null)}
            className="mt-2 w-full rounded-md px-2 py-1 text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            Sin ícono
          </button>
        </div>
      )}
    </div>
  );
}
