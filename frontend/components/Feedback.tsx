"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";

/**
 * Avisos flotantes ("Gasto guardado") y diálogo de confirmación propio, en lugar de
 * `alert()`/`confirm()` del navegador. Los pone `AppShell` para todas las páginas con sesión;
 * los componentes los usan con `useToast()` y `useConfirm()`.
 */

type ToastInput = {
  message: string;
  tone?: "default" | "error";
  /** Botón dentro del aviso, p. ej. "Deshacer" */
  action?: { label: string; onClick: () => void };
  /**
   * Se llama una sola vez cuando el aviso se va **sin** que se haya usado la acción: se
   * terminó el tiempo, se cerró con ×, lo desplazó otro aviso, o la página se está cerrando
   * o saliendo de las páginas con sesión. Es donde se confirma lo que "Deshacer" evitaría.
   */
  onDismiss?: () => void;
  /** Milisegundos; por defecto 5 s (se pausa con el mouse encima o el foco dentro) */
  duration?: number;
};

type ConfirmInput = {
  title: string;
  message?: string;
  /** Texto del botón que confirma (rojo); por defecto "Borrar" */
  confirmLabel?: string;
};

type FeedbackValue = {
  toast: (input: ToastInput) => void;
  confirm: (input: ConfirmInput) => Promise<boolean>;
};

const FeedbackContext = createContext<FeedbackValue | null>(null);

function useFeedback() {
  const value = useContext(FeedbackContext);
  if (!value) throw new Error("useToast/useConfirm deben usarse dentro de <AppShell>");
  return value;
}

export const useToast = () => useFeedback().toast;
export const useConfirm = () => useFeedback().confirm;

type Toast = ToastInput & { id: number; settled: boolean };

/** A lo sumo estos avisos a la vez: uno más desplaza (y confirma) al más viejo */
const MAX_TOASTS = 3;

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<(ConfirmInput & { resolve: (ok: boolean) => void }) | null>(null);
  const nextId = useRef(0);
  // Copia de la lista para los listeners de salida (pagehide/desmontaje), que no ven el estado
  const toastsRef = useRef<Toast[]>([]);

  // `settled` asegura que `onDismiss` corre una sola vez aunque el aviso se cierre por dos
  // caminos a la vez (p. ej. vence justo cuando se cierra la pestaña)
  const settle = useCallback((t: Toast, usedAction: boolean) => {
    if (t.settled) return;
    t.settled = true;
    if (!usedAction) t.onDismiss?.();
  }, []);

  const close = useCallback(
    (id: number, usedAction: boolean) => {
      const t = toastsRef.current.find((x) => x.id === id);
      if (t) settle(t, usedAction);
      toastsRef.current = toastsRef.current.filter((x) => x.id !== id);
      setToasts(toastsRef.current);
    },
    [settle],
  );

  const toast = useCallback(
    (input: ToastInput) => {
      const t: Toast = { ...input, id: ++nextId.current, settled: false };
      const all = [...toastsRef.current, t];
      // Los que no entran se van como si hubiesen vencido
      all.slice(0, Math.max(0, all.length - MAX_TOASTS)).forEach((old) => settle(old, false));
      toastsRef.current = all.slice(-MAX_TOASTS);
      setToasts(toastsRef.current);
    },
    [settle],
  );

  const confirm = useCallback(
    (input: ConfirmInput) =>
      new Promise<boolean>((resolve) => {
        setDialog((prev) => {
          prev?.resolve(false);
          return { ...input, resolve };
        });
      }),
    [],
  );

  // Estable (sin dependencias): el diálogo la usa en su efecto, que así corre una sola vez y
  // no le vuelve a mover el foco cada vez que cambia algo más (p. ej. llega un aviso).
  // Resolver dos veces la misma promesa no hace nada, así que no importa que el modo
  // estricto de React llame dos veces a la función de `setDialog`.
  const answer = useCallback((ok: boolean) => {
    setDialog((current) => {
      current?.resolve(ok);
      return null;
    });
  }, []);

  // Al cerrar la pestaña o salir de las páginas con sesión (p. ej. "Cerrar sesión") se
  // confirma lo pendiente: un borrado a la espera de "Deshacer" no debe perderse en silencio.
  useEffect(() => {
    const flush = () => toastsRef.current.forEach((t) => settle(t, false));
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [settle]);

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <FeedbackContext.Provider value={value}>
      {children}

      {/* Arriba de la barra de pestañas; en el celular, también arriba del botón "+" */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(8.5rem+env(safe-area-inset-bottom))] z-40 flex flex-col items-center gap-2 px-4 sm:bottom-[calc(5rem+env(safe-area-inset-bottom))]"
      >
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onClose={close} />
        ))}
      </div>

      {dialog && (
        <ConfirmDialog
          title={dialog.title}
          message={dialog.message}
          confirmLabel={dialog.confirmLabel}
          onAnswer={answer}
        />
      )}
    </FeedbackContext.Provider>
  );
}

function ToastItem({ toast, onClose }: { toast: Toast; onClose: (id: number, usedAction: boolean) => void }) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(toast.duration ?? 5000);

  // El tiempo corre solo sin el mouse encima ni el foco dentro (da tiempo a leerlo y a
  // llegar al botón con el teclado); al pausar se guarda lo que faltaba
  useEffect(() => {
    if (paused) return;
    const start = Date.now();
    const timer = setTimeout(() => onClose(toast.id, false), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= Date.now() - start;
    };
  }, [paused, toast.id, onClose]);

  const error = toast.tone === "error";
  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-lg py-2.5 pr-2 pl-4 text-sm shadow-lg motion-safe:animate-toast-in ${
        error
          ? "bg-red-700 text-white"
          : "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
      }`}
    >
      <p className="min-w-0 flex-1">{toast.message}</p>
      {toast.action && (
        <button
          onClick={() => {
            toast.action?.onClick();
            onClose(toast.id, true);
          }}
          className={`shrink-0 rounded-md px-2 py-1 font-semibold hover:bg-white/10 ${
            error ? "text-white underline" : "text-emerald-400 dark:text-emerald-700 dark:hover:bg-black/5"
          }`}
        >
          {toast.action.label}
        </button>
      )}
      <button
        onClick={() => onClose(toast.id, false)}
        aria-label="Cerrar aviso"
        className="shrink-0 rounded-md px-2 py-1 opacity-70 hover:opacity-100"
      >
        ×
      </button>
    </div>
  );
}

function ConfirmDialog({
  title,
  message,
  confirmLabel = "Borrar",
  onAnswer,
}: ConfirmInput & { onAnswer: (ok: boolean) => void }) {
  const titleId = useId();
  const messageId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // El foco arranca en "Cancelar" (lo seguro) y vuelve a donde estaba al cerrar
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();

    // En captura sobre `window` y cortando la propagación: si el diálogo está encima de un
    // `Modal` (p. ej. borrar un aporte), Escape cierra solo la confirmación, no los dos
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onAnswer(false);
      } else if (e.key === "Tab") {
        // Dos botones: el foco va y viene entre ellos sin salir del diálogo
        e.preventDefault();
        const next = document.activeElement === cancelRef.current ? confirmRef : cancelRef;
        next.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      previous?.focus();
    };
  }, [onAnswer]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onAnswer(false);
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={message ? messageId : undefined}
        className="w-full max-w-sm rounded-xl border border-zinc-200 bg-background p-5 shadow-lg motion-safe:animate-dialog-in dark:border-zinc-800"
      >
        <h2 id={titleId} className="font-medium">
          {title}
        </h2>
        {message && (
          <p id={messageId} className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            {message}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            onClick={() => onAnswer(false)}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Cancelar
          </button>
          <button
            ref={confirmRef}
            onClick={() => onAnswer(true)}
            className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
