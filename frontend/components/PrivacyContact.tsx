"use client";

import { REPO_URL, usePublicConfig } from "@/lib/demo";
import { authLink } from "./AuthCard";

/** Responsable y a quién escribir: quien administra esta instancia (`CONTACT_NAME`, `CONTACT_EMAIL`) o, si no
 * lo configuró, el repositorio del proyecto. */
export default function PrivacyContact() {
  const config = usePublicConfig();
  const contact = config?.contact;
  return contact ? (
    <p>
      {config.owner && <>El responsable de tus datos es {config.owner}. </>}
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
