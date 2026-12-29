import type { Metadata } from "next";
import Link from "next/link";
import PrivacyContact from "@/components/PrivacyContact";
import { authLink } from "@/components/AuthCard";

export const metadata: Metadata = { title: "Privacidad · Gestor de gastos" };

// Si cambia lo que se guarda o a quién se le manda algo, actualizar este texto y la fecha
const UPDATED = "28 de diciembre de 2026";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-medium">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
        {children}
      </div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-8 p-6 sm:py-12">
      <div className="space-y-2">
        <Link href="/" className="text-sm text-emerald-700 hover:underline dark:text-emerald-400">
          Gestor de gastos
        </Link>
        <h1 className="text-2xl font-semibold">Privacidad</h1>
        <p className="text-sm text-zinc-500">Actualizado el {UPDATED}</p>
      </div>

      <Section title="Un proyecto de estudio">
        <p>
          Gestor de gastos es un proyecto personal, sin fines comerciales. Si solo quieres verlo,
          la demo usa datos de ejemplo y no pide ninguno tuyo.
        </p>
      </Section>

      <Section title="Qué se guarda">
        <ul className="list-disc space-y-2 pl-5">
          <li>Tu correo, tu nombre si lo pones y tus preferencias de moneda.</li>
          <li>
            Tu contraseña, pero solo como un hash: nadie puede leerla, tampoco quien administra
            la app.
          </li>
          <li>
            Lo que cargas: cuentas, movimientos, categorías, presupuestos, recurrentes, cuotas y
            metas. La app no se conecta a tu banco ni pide números de tarjeta.
          </li>
          <li>
            Si importas el resumen de tu banco, el archivo se lee en el servidor y se descarta: no
            se guarda ni se envía a nadie. Solo quedan los movimientos que confirmas, con la
            descripción tal como la escribió el banco.
          </li>
        </ul>
      </Section>

      <Section title="Para qué se usa">
        <p>
          Solo para mostrarte tus finanzas y dejarte entrar: es lo necesario para darte el servicio
          que pides al crear la cuenta. No hay publicidad ni herramientas de
          seguimiento, y tus datos no se venden.
        </p>
        <p>
          Para frenar abusos se cuentan los intentos de acceso y los correos pedidos. Se guarda una
          huella de tu correo o tu dirección IP, no el dato en sí, y dura como mucho unos días.
        </p>
        <p>
          Otros usuarios no pueden ver lo tuyo. Quien administra el servidor tiene acceso técnico a
          la base de datos, donde tus movimientos no están cifrados.
        </p>
      </Section>

      <Section title="Quién más interviene">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Los servicios donde está alojada: Vercel (la app) y Neon (la base de datos, en
            Fráncfort). Pueden registrar datos técnicos como tu dirección IP.
          </li>
          <li>
            Gmail, de Google, que recibe tu dirección para mandarte los enlaces de confirmar
            tu cuenta y recuperar la contraseña.
          </li>
          <li>
            Los tres son empresas de Estados Unidos, así que parte de esos datos puede tratarse
            fuera de la Unión Europea.
          </li>
          <li>
            argentinadatos.com y Frankfurter, para las cotizaciones. Solo se les pide el valor de
            una moneda en una fecha: no reciben nada sobre ti.
          </li>
        </ul>
      </Section>

      <Section title="Cookies">
        <p>
          Dos, las dos necesarias. Una mantiene tu sesión: vence tras 7 días sin usar la app y se
          borra al cerrarla. La otra recuerda, durante 180 días, que ya entraste desde este
          navegador, para que nadie pueda bloquearte la entrada probando contraseñas con tu
          correo; no sirve para entrar ni muestra quién eres. El modo claro u oscuro se recuerda en
          tu navegador.
        </p>
      </Section>

      <Section title="Tus datos son tuyos">
        <p>
          Desde <strong>Mi perfil</strong> puedes descargar todo en un archivo o eliminar tu cuenta.
          Al eliminarla, tus datos se borran al instante de la app; pueden seguir unas horas en el
          historial de la base de datos. Si no la eliminas, se guardan mientras exista tu cuenta.
        </p>
        <p>
          No hay copias de seguridad: si te importa lo que cargas, descárgalo de vez en cuando.
        </p>
        <p>
          También puedes pedir acceder a tus datos, corregirlos, borrarlos o limitar su uso
          escribiendo al contacto de abajo. Si crees que no se respetan tus derechos, puedes
          reclamar ante la{" "}
          <a
            href="https://www.aepd.es"
            target="_blank"
            rel="noopener noreferrer"
            className={authLink}
          >
            Agencia Española de Protección de Datos
          </a>
          .
        </p>
      </Section>

      <Section title="Responsable y contacto">
        <PrivacyContact />
      </Section>
    </main>
  );
}
