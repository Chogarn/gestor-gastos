"use client";

import { REPO_URL, usePublicConfig } from "@/lib/demo";
import { authLink } from "./AuthCard";

/** A quién escribir: el correo de quien administra esta instancia (`CONTACT_EMAIL`) o, si no
 * lo configuró, el repositorio del proyecto. */
export default function PrivacyContact() {
  const contact = usePublicConfig()?.contact;
  return contact ? (
    <p>
      Escribe a{" "}
      <a href={`mailto:${contact}`} className={authLink}>
        {contact}
      </a>
      .
    </p>
  ) : (
    <p>
      Escribe a quien te invitó o, si es sobre el programa, abre un aviso en{" "}
      <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className={authLink}>
        el repositorio del proyecto
      </a>{" "}
      (es público: no pongas datos personales).
    </p>
  );
}
