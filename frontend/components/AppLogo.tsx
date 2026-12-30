/** El ícono de la app (un ticket cuyos renglones son barras). Es el dibujo de `iconos/icono-chico.svg`:
 * si cambia uno, cambiar el otro. El tamaño y las esquinas los pone `className`. */
export default function AppLogo({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true" className={className}>
      <rect width="512" height="512" fill="#059669" />
      <path d="M96 76a36 36 0 0 1 36-36H380a36 36 0 0 1 36 36V472L362.7 432L309.3 472L256 432L202.7 472L149.3 432L96 472z" fill="#fff" />
      <rect x="144" y="96" width="224" height="50" rx="25" fill="#065f46" />
      <rect x="144" y="176" width="144" height="50" rx="25" fill="#fb7185" />
      <rect x="144" y="256" width="192" height="50" rx="25" fill="#2563eb" />
      <rect x="144" y="336" width="96" height="50" rx="25" fill="#fbbf24" />
    </svg>
  );
}
