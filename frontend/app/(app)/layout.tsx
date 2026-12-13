import AppShell from "@/components/AppShell";

// Páginas con sesión: comparten la cabecera de navegación. El grupo `(app)` no forma parte de la URL.
// El fondo gris (`bg-page`) es solo de estas páginas: la portada y el login siguen en blanco.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-page">
      <AppShell>{children}</AppShell>
    </div>
  );
}
