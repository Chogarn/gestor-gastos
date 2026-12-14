"use client";

import { useSearchParams } from "next/navigation";

/**
 * Pestaña activa de una página guardada en la dirección (`?tab=movimientos`), en vez de un
 * `useState`: recargar o volver atrás deja la misma pestaña, y tocar el link de la página en
 * el menú de arriba (que no lleva `?tab`) siempre vuelve a la pestaña por defecto — con
 * `useState`, estando ya en esa página, el link no la reiniciaba.
 *
 * La pestaña por defecto no se escribe en la dirección (queda `/expenses`, no
 * `/expenses?tab=grafico`), y un valor desconocido cae en la por defecto. Usa
 * `history.pushState`, que Next.js integra con su router (`useSearchParams` se actualiza):
 * cada cambio de pestaña es una entrada del historial, así "atrás" vuelve a la anterior.
 *
 * `useSearchParams` obliga a envolver la página en `<Suspense>` para el build estático (ver
 * `app/(app)/expenses/page.tsx`).
 */
export function useTabParam<T extends string>(
  values: readonly T[],
  defaultValue: T,
): [T, (value: T) => void] {
  const params = useSearchParams();
  const raw = params.get("tab");
  const tab = values.find((v) => v === raw) ?? defaultValue;

  function setTab(value: T) {
    if (value === tab) return;
    const url = new URL(window.location.href);
    if (value === defaultValue) url.searchParams.delete("tab");
    else url.searchParams.set("tab", value);
    window.history.pushState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }

  return [tab, setTab];
}
