/** El ícono de la app (billetera con la torta de gastos). Es el dibujo de `iconos/icono-chico.svg`:
 * si cambia uno, cambiar el otro. El tamaño y las esquinas los pone `className`. */
export default function AppLogo({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true" className={className}>
      <rect width="512" height="512" fill="#065f46" />
      <path d="M44 184L324 72a34 34 0 0 1 46 32V184z" fill="#6ee7b7" />
      <path d="M44 180H382a46 46 0 0 1 46 46V398a46 46 0 0 1-46 46H90a46 46 0 0 1-46-46z" fill="#fff" />
      <path d="M474 190H328a122 122 0 0 0 0 244H474a16 16 0 0 0 16-16V206a16 16 0 0 0-16-16z" fill="#065f46" />
      <path d="M460 208H328a104 104 0 0 0 0 208H460a12 12 0 0 0 12-12V220a12 12 0 0 0-12-12z" fill="#022c22" />
      <g fill="none" strokeWidth={52}>
        <path d="M389.4 320.6A62 62 0 0 1 266.6 320.6" stroke="#fff" />
        <path d="M266.6 303.4A62 62 0 0 1 319.4 250.6" stroke="#6ee7b7" />
        <path d="M336.6 250.6A62 62 0 0 1 389.4 303.4" stroke="#fbbf24" />
      </g>
    </svg>
  );
}
