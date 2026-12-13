"use client";

import { useEffect, useRef, useState } from "react";

export type QuickAddAction = {
  label: string;
  onSelect: () => void;
  /** Color del ítem en el menú (gasto = rosa, ingreso = verde) */
  tone: "expense" | "income";
};

type Props = {
  /** Una acción: el botón la dispara directo. Dos o más: abre un menú para elegir. */
  actions: QuickAddAction[];
  /** Nombre accesible del botón cuando abre el menú (con una sola acción se usa la de esa acción) */
  label?: string;
};

const toneClass = {
  expense: "text-rose-600 dark:text-rose-400",
  income: "text-emerald-600 dark:text-emerald-400",
};

const itemClass =
  "block w-full rounded-lg px-3 py-2 text-left text-sm font-medium hover:bg-zinc-100 focus-visible:bg-zinc-100 dark:hover:bg-zinc-900 dark:focus-visible:bg-zinc-900";

/**
 * Botón flotante "+" para cargar un movimiento rápido en el celular (`sm:hidden`: en
 * pantallas grandes ya están los botones de cada página). Va fijo abajo a la derecha,
 * apenas arriba de la barra de pestañas de `Tabs.tsx` (mismo `z-20`, corrido con
 * `bottom`, sin taparla), y por debajo del `z-30` de `Modal.tsx`. El `<main>` que lo usa
 * necesita más relleno abajo en el celular (`pb-44`) para que no tape el final de la lista.
 * `mb-0` por lo mismo que en `TabList`: vive adentro de un `<main className="space-y-6">`.
 *
 * Antes de disparar una acción le devuelve el foco al botón: así el que abre el modal
 * puede guardar `document.activeElement` y devolverle el foco al cerrar, aunque el ítem
 * del menú que se tocó ya no exista.
 */
export default function QuickAddFab({ actions, label = "Añadir" }: Props) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const single = actions.length === 1 ? actions[0] : null;

  useEffect(() => {
    if (!open) return;
    const items = () =>
      Array.from(containerRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    items()[0]?.focus();

    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const list = items();
        const index = list.indexOf(document.activeElement as HTMLElement);
        const step = e.key === "ArrowDown" ? 1 : -1;
        list[(index + step + list.length) % list.length]?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function run(action: QuickAddAction) {
    setOpen(false);
    buttonRef.current?.focus();
    action.onSelect();
  }

  return (
    <div
      ref={containerRef}
      className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 mb-0 sm:hidden"
    >
      {open && !single && (
        <div
          role="menu"
          aria-label={label}
          className="absolute right-0 bottom-full mb-2 w-44 rounded-xl border border-zinc-200 bg-background p-1 shadow-lg dark:border-zinc-800"
        >
          {actions.map((action) => (
            <button
              key={action.label}
              role="menuitem"
              onClick={() => run(action)}
              className={`${itemClass} ${toneClass[action.tone]}`}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
      <button
        ref={buttonRef}
        onClick={() => (single ? run(single) : setOpen((o) => !o))}
        aria-label={single ? single.label : label}
        title={single ? single.label : label}
        {...(single ? {} : { "aria-haspopup": "menu" as const, "aria-expanded": open })}
        className="flex size-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="26"
          height="26"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          className={`transition-transform ${open ? "rotate-45" : ""}`}
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>
  );
}
