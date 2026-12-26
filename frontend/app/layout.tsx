import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import ServiceWorker from "@/components/ServiceWorker";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Gestor de gastos",
  description: "Controla tus gastos mensuales por categoría",
  // Instalada en un iPhone: nombre bajo el ícono (en Android sale de app/manifest.ts)
  appleWebApp: { title: "Gastos" },
};

// Color de la barra del sistema: el del encabezado (--background en globals.css)
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#111113" },
  ],
};

// Bloqueante, antes de que React hidrate: si no hay preferencia guardada, usa la del
// sistema. Sin esto se vería un parpadeo (claro un instante y después salta a oscuro).
const THEME_SCRIPT = `
  try {
    var stored = localStorage.getItem("theme");
    var dark = stored ? stored === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    if (dark) document.documentElement.classList.add("dark");
  } catch (e) {}
`;

// El navegador avisa una sola vez que la app se puede instalar, a veces antes de que React
// hidrate: se guarda para el botón "Instalar app" (lib/install.ts).
const INSTALL_SCRIPT = `
  addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    window.installPrompt = e;
  });
`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: INSTALL_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
