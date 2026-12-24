"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type Question = { title: string; text?: string; action: string; keep?: string; danger?: boolean };
type Open = Question & { answer: (yes: boolean) => void };

function ConfirmDialog({ title, text, action, keep = "Go back", danger, answer }: Open) {
  const box = useRef<HTMLDialogElement>(null),
    id = useId();
  // The browser's own modal dialog holds focus inside and closes with Escape.
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.showModal();
    return () => back?.focus();
  }, []);
  return createPortal(
    <dialog
      ref={box}
      className="confirm"
      aria-labelledby={id}
      aria-describedby={text ? `${id}-text` : undefined}
      onCancel={(e) => {
        e.preventDefault();
        answer(false);
      }}
      onClose={() => answer(false)}
    >
      <div className="stack">
        <h2 id={id}>{title}</h2>
        {text && <p id={`${id}-text`}>{text}</p>}
        <div className="row">
          <button type="button" className="btn plain" autoFocus onClick={() => answer(false)}>
            {keep}
          </button>
          <button type="button" className={`btn ${danger ? "danger" : ""}`} onClick={() => answer(true)}>
            {action}
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
/** Asks before something that cannot be undone or that spends money: `if (!(await ask({ ... }))) return;` */
export function useConfirm() {
  const [open, setOpen] = useState<Open | null>(null);
  const ask = useCallback(
    (q: Question) =>
      new Promise<boolean>((resolve) =>
        setOpen({
          ...q,
          answer: (yes) => {
            setOpen(null);
            resolve(yes);
          },
        }),
      ),
    [],
  );
  return [ask, open && <ConfirmDialog {...open} />] as const;
}
