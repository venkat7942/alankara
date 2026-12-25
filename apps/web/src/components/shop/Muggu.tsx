/**
 * A muggu, the drawing made at the door of a Telugu home: a line that threads between dots and closes on itself.
 * It is worked out here from the dots alone. At every gap between two dots the line crosses itself; where no dot
 * follows, it turns around the last one.
 */
type Dot = [x: number, y: number];
const SIDES = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;
export const diamond = (half: number): Dot[] => {
  const dots: Dot[] = [];
  for (let y = -half; y <= half; y++) for (let x = -half + Math.abs(y); x <= half - Math.abs(y); x++) dots.push([x, y]);
  return dots;
};
export const strip = (length: number): Dot[] => Array.from({ length }, (_, x) => [x, 0]);
export function threads(dots: Dot[]) {
  const has = new Set(dots.map(([x, y]) => `${x},${y}`)),
    done = new Set<string>(),
    paths: string[] = [];
  const at = (x: number, y: number, side: number) => {
    const [dx, dy] = SIDES[side]!,
      open = has.has(`${x + dx},${y + dy}`),
      far = open ? 0.5 : 0.62;
    return { px: x + dx * far, py: y + dy * far, open };
  };
  for (const [sx, sy] of dots)
    for (let first = 0; first < 4; first++)
      for (const turn of [1, 3]) {
        let [x, y, from, step] = [sx, sy, first, turn],
          path = "";
        // Inside a cell the line always runs from one side to the next one around the dot.
        for (;;) {
          const to = (from + step) % 4,
            key = `${x},${y},${Math.min(from, to)},${Math.max(from, to)}`;
          if (done.has(key)) break;
          done.add(key);
          const a = at(x, y, from),
            b = at(x, y, to),
            f = SIDES[from]!,
            t = SIDES[to]!,
            // Through a crossing it runs diagonally; around the outside it runs along the edge.
            way = [t[0] - f[0], t[1] - f[1]] as const,
            out = a.open ? [way[0] * 0.17, way[1] * 0.17] : [t[0] * 0.36, t[1] * 0.36],
            into = b.open ? [way[0] * 0.17, way[1] * 0.17] : [-f[0] * 0.36, -f[1] * 0.36],
            n = (v: number) => Number(v.toFixed(3));
          if (!path) path = `M${n(a.px)} ${n(a.py)}`;
          path += `C${n(a.px + out[0]!)} ${n(a.py + out[1]!)} ${n(b.px - into[0]!)} ${n(b.py - into[1]!)} ${n(b.px)} ${n(b.py)}`;
          if (b.open) {
            // Straight on into the next cell, entering by the side that faces this one.
            x += t[0];
            y += t[1];
            from = (to + 2) % 4;
            step = 4 - step;
          } else from = to;
        }
        if (path) paths.push(path);
      }
  return paths;
}
export default function Muggu({
  dots = diamond(3),
  draw,
  className = "",
  line = 0.055,
}: {
  dots?: Dot[];
  /** Draws itself once when the page opens. */
  draw?: boolean;
  className?: string;
  line?: number;
}) {
  const xs = dots.map((d) => d[0]),
    ys = dots.map((d) => d[1]),
    x = Math.min(...xs) - 0.75,
    y = Math.min(...ys) - 0.75;
  return (
    <svg
      className={`muggu ${draw ? "draws" : ""} ${className}`}
      viewBox={`${x} ${y} ${Math.max(...xs) - x + 0.75} ${Math.max(...ys) - y + 0.75}`}
      aria-hidden
    >
      {dots.map(([cx, cy]) => (
        <circle key={`${cx},${cy}`} cx={cx} cy={cy} r={0.075} />
      ))}
      {threads(dots).map((d, i) => (
        <path
          key={i}
          d={d}
          pathLength={1}
          strokeWidth={line}
          style={draw ? { animationDelay: `${i * 0.35}s` } : undefined}
        />
      ))}
    </svg>
  );
}
