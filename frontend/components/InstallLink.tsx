"use client";

import { useCallback, useRef, useState } from "react";
import { promptInstall, useCanInstall } from "@/lib/install";
import { InstallIcon } from "./icons";
import InstallHelp from "./InstallHelp";

/** "Instalar app" de la portada: discreto, para que lo principal siga siendo la demo. */
export default function InstallLink() {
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
        className="mt-3 inline-flex items-center gap-1.5 py-1 text-sm font-medium text-emerald-700 underline-offset-4 hover:underline dark:text-emerald-400"
      >
        <InstallIcon />
        Instalar app
      </button>
      {help && <InstallHelp onClose={closeHelp} />}
    </>
  );
}
