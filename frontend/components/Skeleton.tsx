/**
 * Esqueletos de carga: bloques grises que laten con la forma aproximada del contenido, en vez
 * del texto "Cargando…". El latido se apaga con "reducir movimiento" del sistema.
 */

const bone = "rounded-md bg-zinc-200/80 motion-safe:animate-pulse dark:bg-zinc-800";

/** Un bloque suelto; el tamaño va en `className` (p. ej. `h-4 w-32`) */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`${bone} ${className}`} />;
}

/**
 * Contenedor accesible: avisa "Cargando…" a los lectores de pantalla (los bloques en sí
 * están ocultos para ellos) y dibuja lo que se le pase como forma del contenido.
 */
export function Loading({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">Cargando…</span>
      {children}
    </div>
  );
}

/** Forma de un formulario (para los diálogos que esperan las cuentas antes de mostrarlo) */
export function FormSkeleton({ fields = 4 }: { fields?: number }) {
  return (
    <Loading className="space-y-4">
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="space-y-1.5">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-9 w-full" />
        </div>
      ))}
      <div className="flex justify-end gap-2 pt-1">
        <Skeleton className="h-9 w-24" />
        <Skeleton className="h-9 w-24" />
      </div>
    </Loading>
  );
}

/** Forma de una lista de filas (texto a la izquierda, importe a la derecha) */
export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <Loading className="space-y-3 py-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-4">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="h-4 w-20" />
        </div>
      ))}
    </Loading>
  );
}
