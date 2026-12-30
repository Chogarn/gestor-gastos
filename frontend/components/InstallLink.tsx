"use client";

import { useCallback, useRef, useState } from "react";
import { promptInstall, useCanInstall } from "@/lib/install";
import { landingButton } from "./DemoActions";
import { InstallIcon } from "./icons";
import InstallHelp from "./InstallHelp";

/** Botón "Instalar app" de la portada; no aparece dentro de la app ya instalada. */
export default function InstallLink({ variant }: { variant: keyof typeof landingButton }) {
  const canInstall = useCanInstall();
  const [help, setHelp] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const closeHelp = useCallback(() => {
    setHelp(false);
    buttonRef.current?.focus();
  }, []);

  if (!canInstall) return null;
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={async () => setHelp(!(await promptInstall()))}
        className={landingButton[variant]}
      >
        <InstallIcon />
        Instalar app
      </button>
      {help && <InstallHelp onClose={closeHelp} />}
    </>
  );
}
