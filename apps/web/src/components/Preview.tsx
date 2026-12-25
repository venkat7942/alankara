"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
const WIDTHS = [
  ["Desktop", 1200],
  ["Tablet", 768],
  ["Phone", 390],
] as const;
/**
 * Shows part of the website at the width of a device. The website lays itself out by this width, not by the window.
 * Links stay inside the preview: pages open as previews, the rest says where it would go.
 */
export default function Preview({ children, base }: { children: ReactNode; base?: string }) {
  const [width, setWidth] = useState<number>(1200),
    [said, setSaid] = useState(""),
    [room, setRoom] = useState(1200),
    box = useRef<HTMLDivElement>(null),
    router = useRouter();
  // A desktop is wider than the space beside the menu, so it is shown smaller instead of cut off.
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setRoom(e!.contentRect.width));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <div className="stack">
      <div className="row">
        <div className="subparts" role="group" aria-label="Show as">
          {WIDTHS.map(([name, w]) => (
            <button key={w} type="button" aria-pressed={w === width} onClick={() => setWidth(w)}>
              {name}
            </button>
          ))}
        </div>
        <span className="soft" role="status">
          {said}
        </span>
      </div>
      <div
        className="device"
        ref={box}
        onSubmitCapture={(e) => {
          e.preventDefault();
          setSaid("Search works on the website, not in this preview.");
        }}
        onClickCapture={(e) => {
          const link = (e.target as Element).closest("a")?.getAttribute("href");
          if (!link || link.startsWith("#")) return;
          e.preventDefault();
          e.stopPropagation();
          const page = /^\/pages\/([\w-]+)$/.exec(link)?.[1];
          if (base && (page || link === "/")) router.push(`${base}?show=${page ?? "home"}`, { scroll: false });
          else setSaid(`On the website, this link opens ${link}`);
        }}
      >
        <div style={{ width, zoom: Math.min(1, room / width) }}>{children}</div>
      </div>
    </div>
  );
}
