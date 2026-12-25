"use client";
import { useState, type ReactNode } from "react";
const WIDTHS = [
  ["Desktop", 1200],
  ["Tablet", 768],
  ["Phone", 390],
] as const;
/** Shows part of the website at the width of a device. The website lays itself out by this width, not by the window. */
export default function Preview({ children }: { children: ReactNode }) {
  const [width, setWidth] = useState<number>(1200);
  return (
    <div className="stack">
      <div className="parts" role="group" aria-label="Show as">
        {WIDTHS.map(([name, w]) => (
          <button key={w} type="button" aria-pressed={w === width} onClick={() => setWidth(w)}>
            {name}
          </button>
        ))}
      </div>
      <div className="device">
        <div style={{ width }}>{children}</div>
      </div>
    </div>
  );
}
