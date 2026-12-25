import Muggu, { diamond } from "./Muggu";
/** Line drawings for the main categories, with the dots of a muggu. Used until the owner gives a category its own picture. */
const LINES: Record<string, { lines: string[]; dots: [number, number][] }> = {
  "womens-ethnic-wear": {
    lines: [
      "M12 14 H88",
      "M24 14 V92 H60 V14",
      "M60 22 L78 30 V104 H42 V92",
      "M30 14 V92",
      "M42 84 H60 M60 84 H78",
      "M42 78 H78",
      "M46 104 v8 M54 104 v8 M62 104 v8 M70 104 v8 M78 104 v8 M42 104 v8",
      "M69 40 q9 10 1 20 q-9 4 -9 -5 q1 -7 8 -5 q-1 -5 0 -10 Z",
    ],
    dots: [
      [48, 91],
      [60, 91],
      [72, 91],
      [45, 28],
      [45, 42],
      [45, 56],
      [66, 56],
    ],
  },
  jewellery: {
    lines: [
      "M50 12 a7 7 0 1 1 -.1 0",
      "M50 26 V38",
      "M50 38 Q74 46 76 78 H24 Q26 46 50 38",
      "M20 78 H80",
      "M34 66 Q42 56 50 66 Q58 56 66 66",
    ],
    dots: [
      [26, 88],
      [38, 92],
      [50, 94],
      [62, 92],
      [74, 88],
      [50, 52],
    ],
  },
  accessories: {
    lines: [
      "M30 44 Q50 34 70 44 Q92 72 80 98 Q50 114 20 98 Q8 72 30 44 Z",
      "M30 44 Q50 54 70 44",
      "M34 40 Q30 10 50 10 Q70 10 66 40",
      "M50 64 Q64 76 50 90 Q36 76 50 64 Z",
    ],
    dots: [
      [50, 77],
      [28, 80],
      [72, 80],
    ],
  },
  "home-decor": {
    lines: [
      "M8 18 H92",
      "M12 18 Q20 40 28 18 Q36 40 44 18 Q52 40 60 18 Q68 40 76 18 Q82 36 88 18",
      "M20 34 V84",
      "M50 34 V100",
      "M80 34 V84",
      "M20 84 q-8 10 0 18 q8 -8 0 -18",
      "M50 98 q-8 10 0 16 q8 -6 0 -16",
      "M80 84 q-8 10 0 18 q8 -8 0 -18",
    ],
    dots: [
      [20, 48],
      [20, 64],
      [50, 52],
      [50, 68],
      [50, 84],
      [80, 48],
      [80, 64],
    ],
  },
  "pooja-essentials": {
    lines: [
      "M12 70 Q50 84 88 70 Q80 104 50 104 Q20 104 12 70 Z",
      "M12 70 Q50 58 88 70",
      "M50 64 Q34 44 50 18 Q66 44 50 64 Z",
      "M50 58 Q44 48 50 38 Q56 48 50 58",
    ],
    dots: [
      [32, 88],
      [50, 93],
      [68, 88],
      [30, 34],
      [70, 34],
      [50, 8],
    ],
  },
  "kids-ethnic-wear": {
    lines: [
      "M36 14 Q50 26 64 14 L88 30 L80 46 L70 40 V100 Q50 106 30 100 V40 L20 46 L12 30 Z",
      "M50 22 V58",
      "M30 92 Q50 98 70 92",
    ],
    dots: [
      [56, 34],
      [56, 46],
      [40, 82],
      [50, 84],
      [60, 82],
    ],
  },
};
export default function Drawing({ slug }: { slug: string }) {
  const d = LINES[slug];
  if (!d) return <Muggu dots={diamond(2)} line={0.05} />;
  return (
    <svg className="muggu" viewBox="0 0 100 120" aria-hidden>
      {d.lines.map((x) => (
        <path key={x} d={x} strokeWidth={1.6} />
      ))}
      {d.dots.map(([x, y]) => (
        <circle key={`${x},${y}`} cx={x} cy={y} r={2} />
      ))}
    </svg>
  );
}
