type Props = {
  /** Ícono de `icons.tsx` (decorativo) */
  icon: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  /** Botón o enlace para salir del vacío; solo donde no haya ya uno a la vista */
  action?: React.ReactNode;
};

/**
 * Estado vacío de una lista o un gráfico: ícono grande en un círculo suave, una frase que
 * dice qué falta y, si hace falta, una acción. Reemplaza las líneas sueltas de texto gris.
 */
export default function EmptyState({ icon, title, description, action }: Props) {
  return (
    <div className="flex flex-col items-center px-4 py-8 text-center">
      <span
        aria-hidden="true"
        className="mb-3 flex size-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 *:size-7 dark:bg-emerald-950/40 dark:text-emerald-400"
      >
        {icon}
      </span>
      <p className="font-medium">{title}</p>
      {description && (
        <p className="mt-1 max-w-sm text-sm text-zinc-500 dark:text-zinc-400">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Estilo del botón/enlace de acción dentro de `EmptyState` */
export const emptyStateAction =
  "inline-block rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700";
