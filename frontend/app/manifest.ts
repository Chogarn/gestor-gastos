import type { MetadataRoute } from "next";

/** Lo que usa el celular al instalar la app en la pantalla de inicio. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Gestor de gastos",
    // Nombre debajo del ícono: el completo se cortaría
    short_name: "Gastos",
    description: "Controla tus ingresos y gastos",
    lang: "es",
    // Sin sesión, AppShell manda a /login
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#059669",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // Sin esquinas redondeadas: Android la recorta con su propia forma
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
