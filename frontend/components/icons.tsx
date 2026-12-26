// Íconos de trazo para la barra de pestañas (mismo estilo que los de editar/borrar de
// `TransactionsByDay.tsx`: sin relleno, trazo de 2px, puntas redondeadas). Cada uno es
// puramente decorativo (`aria-hidden`) — el texto de la pestaña ya dice de qué se trata.

const common = {
  viewBox: "0 0 24 24",
  width: 20,
  height: 20,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

/** Gráfico circular por categoría */
export function ChartIcon() {
  return (
    <svg {...common}>
      <path d="M21.21 15.89A10 10 0 1 1 8 2.83" />
      <path d="M22 12A10 10 0 0 0 12 2v10z" />
    </svg>
  );
}

/** Evolución / tendencia en el tiempo */
export function TrendIcon() {
  return (
    <svg {...common}>
      <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
      <polyline points="17 6 23 6 23 12" />
    </svg>
  );
}

/** Lista de movimientos */
export function ListIcon() {
  return (
    <svg {...common}>
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="18" x2="14" y2="18" />
    </svg>
  );
}

/** Recurrentes: se repite */
export function RepeatIcon() {
  return (
    <svg {...common}>
      <polyline points="17 1 21 5 17 9" />
      <path d="M3 11V9a4 4 0 0 1 4-4h14" />
      <polyline points="7 23 3 19 7 15" />
      <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    </svg>
  );
}

/** Presupuestos: tope/objetivo */
export function TargetIcon() {
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  );
}

/** Metas de ahorro: bandera (distinto del blanco de Presupuestos) */
export function FlagIcon() {
  return (
    <svg {...common}>
      <path d="M4 22V4" />
      <path d="M4 4h13l-2 4 2 4H4" />
    </svg>
  );
}

/** Categorías: etiqueta */
export function TagIcon() {
  return (
    <svg {...common}>
      <path d="M20.59 13.41 13.41 20.59a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
      <line x1="7" y1="7" x2="7.01" y2="7" />
    </svg>
  );
}

/** Balance: signo pesos/dólar */
export function DollarIcon() {
  return (
    <svg {...common}>
      <line x1="12" y1="1" x2="12" y2="23" />
      <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
    </svg>
  );
}

// Tipos de cuenta (tarjetas de /accounts)

/** Efectivo: billete */
export function CashIcon() {
  return (
    <svg {...common}>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6 12h.01M18 12h.01" />
    </svg>
  );
}

/** Banco: edificio con columnas */
export function BankIcon() {
  return (
    <svg {...common}>
      <path d="M3 10 12 4l9 6" />
      <path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8" />
      <path d="M3 21h18" />
    </svg>
  );
}

/** Tarjeta: tarjeta con banda */
export function CardIcon() {
  return (
    <svg {...common}>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
      <path d="M6 15h4" />
    </svg>
  );
}

/** Billetera virtual */
export function WalletIcon() {
  return (
    <svg {...common}>
      <path d="M20 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-4a2 2 0 0 0 0 4h4v3a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V5" />
    </svg>
  );
}

/** Otra: círculo con puntos */
export function DotsIcon() {
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="10" />
      <path d="M8 12h.01M12 12h.01M16 12h.01" />
    </svg>
  );
}

// Íconos chicos (16px) de acción, para botones de editar/borrar en listas
const small = { ...common, width: 16, height: 16 };

/** Editar (lápiz) */
export function PencilIcon() {
  return (
    <svg {...small}>
      <path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
    </svg>
  );
}

/** Borrar (tacho) */
export function TrashIcon() {
  return (
    <svg {...small}>
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

/** Destellos: algo que la app propuso sola (la categoría sugerida). Más chico, va junto a
 * un texto de 12px */
export function SparklesIcon() {
  return (
    <svg {...common} width={14} height={14}>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
    </svg>
  );
}

/** Reproducir: "Probar la demo" */
export function PlayIcon() {
  return (
    <svg {...common}>
      <polygon points="6 3 20 12 6 21 6 3" />
    </svg>
  );
}

/** Código fuente: "Ver el código" (no es el logo de GitHub, para no usar marcas ajenas) */
export function CodeIcon() {
  return (
    <svg {...common}>
      <polyline points="16 18 22 12 16 6" />
      <polyline points="8 6 2 12 8 18" />
    </svg>
  );
}

/** Información: la franja del modo demo */
export function InfoIcon() {
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  );
}

/** Sobre: "Revisa tu correo" */
export function MailIcon() {
  return (
    <svg {...common}>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-10 6L2 7" />
    </svg>
  );
}

/** Candado: recuperar la contraseña */
export function LockIcon() {
  return (
    <svg {...common}>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

/** Tilde: listo */
export function CheckIcon() {
  return (
    <svg {...common}>
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

/** Instalar la app: flecha hacia una bandeja */
export function InstallIcon() {
  return (
    <svg {...small}>
      <path d="M12 3v12M7 10l5 5 5-5M4 21h16" />
    </svg>
  );
}
