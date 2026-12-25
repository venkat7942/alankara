"use client";
import { useEffect, useRef, type ReactNode } from "react";
/** Buttons behind one button. Closes with Escape, and when you click somewhere else. */
export default function Menu({ label, children }: { label: string; children: ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => {
      const at = e.target as Element;
      // A question opened from the menu is still part of it.
      if (box.current?.open && !box.current.contains(at) && !at.closest?.("dialog")) box.current.open = false;
    };
    document.addEventListener("click", away);
    return () => document.removeEventListener("click", away);
  }, []);
  return (
    <details
      ref={box}
      className="menu"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !box.current || (e.target as Element).closest("dialog")) return;
        box.current.open = false;
        box.current.querySelector("summary")?.focus();
      }}
    >
      <summary className="btn plain">{label}</summary>
      <div className="stack tight">{children}</div>
    </details>
  );
}
