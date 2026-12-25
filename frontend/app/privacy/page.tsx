import type { Metadata } from "next";
import Link from "next/link";
import PrivacyContact from "@/components/PrivacyContact";

export const metadata: Metadata = { title: "Privacidad · Gestor de gastos" };

// Si cambia lo que se guarda o a quién se le manda algo, actualizar este texto y la fecha
const UPDATED = "26 de diciembre de 2026";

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
        </ul>
      </Section>

      <Section title="Para qué se usa">
        <p>
          Solo para mostrarte tus finanzas y dejarte entrar. No hay publicidad ni herramientas de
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
            Los servicios donde está alojada la app y su base de datos, que pueden registrar datos
            técnicos como tu dirección IP.
          </li>
          <li>
            El servicio de correo, que recibe tu dirección para mandarte los enlaces de confirmar
            tu cuenta y recuperar la contraseña.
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
          Al eliminarla, tus datos se borran al instante de la app; pueden seguir un tiempo en las
          copias de seguridad, hasta que se renuevan.
        </p>
      </Section>

      <Section title="Contacto">
        <PrivacyContact />
      </Section>
    </main>
  );
}
