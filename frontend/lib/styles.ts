/**
 * Franja destacada arriba de una tarjeta con la cifra principal (balance del mes, saldo
 * total). Va dentro de una tarjeta con `p-6` y `overflow-hidden`: los márgenes negativos la
 * llevan hasta el borde y el `overflow-hidden` de la tarjeta le recorta las esquinas.
 *
 * Verde si es positivo y rojo si es negativo, en tonos 700–800 para que el texto blanco
 * (incluido el chico de la etiqueta) tenga contraste AA.
 */
export function heroBand(negative: boolean) {
  return `-mx-6 -mt-6 mb-6 bg-linear-to-br px-6 py-7 text-center text-white ${
    negative ? "from-rose-700 to-rose-800" : "from-emerald-700 to-emerald-800"
  }`;
}

/** Tarjeta blanca estándar sobre el fondo gris de las páginas con sesión */
export const card =
  "rounded-xl border border-zinc-200/80 bg-background p-5 shadow-sm dark:border-zinc-800";

/** Título chico de una tarjeta ("Proyección a fin de mes", "En qué se fue"…) */
export const cardTitle = "text-sm font-medium text-zinc-600 dark:text-zinc-400";

/** Etiqueta chica dentro de `heroBand` */
export const heroLabel = "text-sm text-white/85";
