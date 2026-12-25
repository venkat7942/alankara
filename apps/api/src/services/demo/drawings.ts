import sharp from "sharp";

/** Simple drawings made by this file. No photo of a real product is used, and each one says SAMPLE. */
const W = 960,
  H = 1200;
export type Shape = keyof typeof SHAPES;
type Paint = { main: string; dark: string; light: string; gold: string };

const mix = (hex: string, to: number, share: number) =>
  "#" +
  [1, 3, 5]
    .map((i) =>
      Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - share) + to * share)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
const path = (d: string, fill: string, more = "") => `<path d="${d}" fill="${fill}" ${more}/>`;
const line = (d: string, color: string, width = 6) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const dot = (x: number, y: number, r: number, fill: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const ring = (x: number, y: number, r: number, color: string, width: number) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
const times = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join("");
const around = (n: number, r: number, cx: number, cy: number, f: (x: number, y: number, i: number) => string) =>
  times(n, (i) =>
    f(
      cx + r * Math.cos((i / n) * 2 * Math.PI - Math.PI / 2),
      cy + r * Math.sin((i / n) * 2 * Math.PI - Math.PI / 2),
      i,
    ),
  );
const flower = (x: number, y: number, r: number, petal: string, heart: string) =>
  around(8, r, x, y, (a, b) => dot(a, b, r * 0.45, petal)) + dot(x, y, r * 0.5, heart);

const top = (p: Paint, sleeve: string) =>
  path(sleeve, p.main) + path("M400 260 Q480 340 560 260 L620 285 L600 560 L360 560 L340 285 Z", p.main);
const skirt = (p: Paint, y: number, wide: number) =>
  path(`M370 ${y} L590 ${y} L${480 + wide} 1010 Q480 1070 ${480 - wide} 1010 Z`, p.main) +
  times(5, (i) => line(`M${410 + i * 35} ${y + 20} L${480 + (i - 2) * wide * 0.4} 1000`, p.dark, 3)) +
  line(`M${480 - wide + 8} 975 Q480 1035 ${480 + wide - 8} 975`, p.gold, 16) +
  line(`M${480 - wide + 22} 935 Q480 992 ${480 + wide - 22} 935`, p.gold, 5);
const beads = (p: Paint, y: number, wide: number, deep: number, n: number, r: number, fill: string) =>
  times(n, (i) => {
    const t = (i / (n - 1)) * 2 - 1;
    return dot(480 + t * wide, y + deep * (1 - t * t), r, i % 3 ? fill : p.main);
  });
const drop = (x: number, y: number, k: number, p: Paint) =>
  dot(x, y, 26 * k, p.gold) +
  dot(x, y, 13 * k, p.main) +
  path(
    `M${x - 78 * k} ${y + 150 * k} Q${x - 70 * k} ${y + 40 * k} ${x} ${y + 34 * k} Q${x + 70 * k} ${y + 40 * k} ${x + 78 * k} ${y + 150 * k} Z`,
    p.gold,
  ) +
  line(`M${x - 62 * k} ${y + 118 * k} L${x + 62 * k} ${y + 118 * k}`, p.main, 10 * k) +
  times(7, (i) => dot(x + (i - 3) * 24 * k, y + 170 * k, 10 * k, i % 2 ? p.main : p.gold));

export const SHAPES = {
  saree: (p: Paint): string =>
    path("M330 250 Q480 200 630 250 L720 1000 Q480 1060 240 1000 Z", p.main) +
    times(6, (i) => line(`M${380 + i * 40} 250 L${300 + i * 72} 1010`, p.dark, 3)) +
    path("M330 250 L455 225 L745 905 L620 1000 Z", p.light) +
    line("M340 262 L632 985", p.gold, 18) +
    line("M448 240 L738 900", p.gold, 10) +
    times(6, (i) => flower(440 + i * 42, 360 + i * 98, 15, p.gold, p.main)) +
    line("M246 968 Q480 1030 716 968", p.gold, 22),
  kurti: (p: Paint): string =>
    path(
      "M400 230 Q480 310 560 230 L650 270 L760 560 L690 590 L640 470 L690 960 L270 960 L320 470 L270 590 L200 560 L310 270 Z",
      p.main,
    ) +
    line("M480 285 L480 520", p.gold, 8) +
    times(4, (i) => dot(480, 325 + i * 55, 9, p.light)) +
    line("M278 928 L682 928", p.gold, 16) +
    times(8, (i) => flower(350 + (i % 4) * 88, 620 + Math.floor(i / 4) * 160, 17, p.light, p.gold)),
  set: (p: Paint): string =>
    path("M390 880 L470 880 L455 1040 L405 1040 Z M490 880 L570 880 L555 1040 L505 1040 Z", p.light) + SHAPES.kurti(p),
  lehenga: (p: Paint): string =>
    top(p, "M340 285 L230 440 L300 480 L370 390 Z M620 285 L730 440 L660 480 L590 390 Z") +
    skirt(p, 600, 320) +
    path("M600 270 L690 300 L800 900 L730 920 Z", p.light) +
    times(7, (i) => flower(300 + i * 60, 860 + (i % 2) * 40, 14, p.gold, p.light)),
  blouse: (p: Paint): string =>
    path(
      "M370 380 Q480 520 590 380 L700 420 L800 640 L690 690 L650 600 L650 860 Q480 900 310 860 L310 600 L270 690 L160 640 L260 420 Z",
      p.main,
    ) +
    line("M372 388 Q480 528 588 388", p.gold, 14) +
    line("M178 640 L275 682 M785 640 L688 682", p.gold, 14) +
    line("M314 838 Q480 878 646 838", p.gold, 14),
  dress: (p: Paint): string =>
    top(p, "M340 285 L270 400 L340 440 L380 380 Z M620 285 L690 400 L620 440 L580 380 Z") + skirt(p, 555, 270),
  cloth: (p: Paint): string =>
    path("M280 230 L560 230 L560 1000 L280 1000 Z", p.main) +
    path("M470 230 L700 300 L700 1040 L470 1000 Z", p.light) +
    line("M280 960 L560 960 M470 962 L700 1000", p.gold, 26) +
    line("M306 230 L306 940", p.gold, 8) +
    times(8, (i) => flower(385 + (i % 2) * 80, 320 + Math.floor(i / 2) * 165, 17, p.gold, p.light)) +
    times(14, (i) => line(`M${288 + i * 20} 1000 L${288 + i * 20} 1040`, p.gold, 4)),
  necklace: (p: Paint): string =>
    line("M250 260 Q300 700 480 760 Q660 700 710 260", p.gold, 12) +
    beads(p, 300, 225, 400, 25, 17, p.gold) +
    dot(480, 800, 78, p.gold) +
    flower(480, 800, 42, p.main, p.light) +
    times(5, (i) => dot(420 + i * 30, 900 + (i % 2) * 12, 13, p.main)),
  earrings: (p: Paint): string => drop(330, 420, 1.35, p) + drop(630, 420, 1.35, p),
  studs: (p: Paint): string => flower(330, 620, 78, p.gold, p.main) + flower(630, 620, 78, p.gold, p.main),
  bangles: (p: Paint): string =>
    times(5, (i) => ring(480, 480 + i * 56, 245, i % 2 ? p.gold : p.main, 24)) +
    around(20, 245, 480, 704, (x, y) => dot(x, y, 8, p.light)),
  bracelet: (p: Paint): string =>
    ring(480, 620, 235, p.gold, 8) +
    around(22, 235, 480, 620, (x, y, i) => dot(x, y, i % 4 ? 28 : 36, i % 4 ? p.main : p.gold)),
  ring: (p: Paint): string => ring(480, 740, 180, p.gold, 36) + flower(480, 500, 86, p.main, p.gold),
  anklet: (p: Paint): string =>
    line("M230 480 Q480 830 730 480", p.main, 14) +
    beads(p, 480, 240, 176, 15, 16, p.light) +
    times(
      9,
      (i) =>
        line(`M${290 + i * 47} ${560 + 100 * (1 - ((i - 4) / 4) ** 2)} v46`, p.dark, 5) +
        dot(290 + i * 47, 622 + 100 * (1 - ((i - 4) / 4) ** 2), 18, p.main),
    ),
  jewellery: (p: Paint): string =>
    `<g transform="translate(0 -60)">${SHAPES.necklace(p)}</g>` + drop(270, 900, 0.8, p) + drop(690, 900, 0.8, p),
  clip: (p: Paint): string =>
    path("M200 640 Q480 540 760 640 L750 690 Q480 600 210 690 Z", p.gold) +
    flower(480, 600, 92, p.main, p.gold) +
    flower(290, 630, 52, p.light, p.gold) +
    flower(670, 630, 52, p.light, p.gold),
  handbag: (p: Paint): string =>
    line("M330 500 Q330 260 480 260 Q630 260 630 500", p.gold, 26) +
    path("M240 480 L720 480 L770 960 Q480 1000 190 960 Z", p.main) +
    path("M240 480 L720 480 L700 660 Q480 760 260 660 Z", p.dark) +
    flower(480, 690, 34, p.gold, p.light),
  clutch: (p: Paint): string =>
    path("M190 460 L770 460 L770 860 L190 860 Z", p.main) +
    path("M190 460 L770 460 L480 700 Z", p.dark) +
    line("M190 460 L480 700 L770 460", p.gold, 12) +
    flower(480, 700, 40, p.gold, p.light) +
    times(6, (i) => flower(260 + i * 88, 795, 17, p.gold, p.light)),
  potli: (p: Paint): string =>
    path("M400 440 Q180 700 260 900 Q480 1020 700 900 Q780 700 560 440 Z", p.main) +
    path("M340 330 Q480 390 620 330 L560 440 L400 440 Z", p.light) +
    line("M392 446 L568 446", p.gold, 20) +
    line("M400 440 Q300 250 480 220 Q660 250 560 440", p.gold, 9) +
    times(5, (i) => flower(330 + i * 75, 700 + (i % 2) * 80, 24, p.gold, p.light)) +
    times(3, (i) => dot(420 + i * 60, 985, 16, p.gold)),
  bindi: (p: Paint): string =>
    path("M230 300 L730 300 L730 960 L230 960 Z", p.light) +
    times(12, (i) =>
      dot(330 + (i % 3) * 150, 400 + Math.floor(i / 3) * 155, 34 - (i % 4) * 4, i % 2 ? p.gold : p.main),
    ),
  hanging: (p: Paint): string =>
    line("M480 200 L480 330 M300 420 L300 860 M480 420 L480 960 M660 420 L660 860", p.gold, 6) +
    path("M210 350 Q480 240 750 350 L750 420 Q480 320 210 420 Z", p.main) +
    [300, 480, 660]
      .map(
        (x) =>
          flower(x, 560, 44, p.main, p.gold) +
          flower(x, 720, 36, p.light, p.gold) +
          path(`M${x - 34} 860 Q${x} 790 ${x + 34} 860 L${x + 42} 880 L${x - 42} 880 Z`, p.gold),
      )
      .join(""),
  figure: (p: Paint): string =>
    path("M330 930 L630 930 L660 1000 L300 1000 Z", p.gold) +
    dot(480, 380, 78, p.main) +
    path("M480 450 Q340 560 370 930 L590 930 Q620 560 480 450 Z", p.main) +
    around(11, 215, 480, 560, (x, y, i) =>
      y < 660 ? line(`M480 560 L${x} ${y}`, p.dark, 4) + dot(x, y, 30, i % 2 ? p.gold : p.light) : "",
    ) +
    dot(480, 380, 40, p.light),
  diya: (p: Paint): string =>
    [300, 480, 660]
      .map((x, i) => {
        const y = i === 1 ? 640 : 800;
        return (
          path(`M${x - 120} ${y} Q${x} ${y + 150} ${x + 120} ${y} Z`, i === 1 ? p.main : p.dark) +
          line(`M${x - 116} ${y + 4} L${x + 116} ${y + 4}`, p.gold, 14) +
          path(`M${x} ${y - 130} Q${x + 44} ${y - 50} ${x} ${y - 10} Q${x - 44} ${y - 50} ${x} ${y - 130} Z`, "#e8a21c")
        );
      })
      .join(""),
  plate: (p: Paint): string =>
    dot(480, 620, 300, p.gold) +
    dot(480, 620, 262, p.main) +
    ring(480, 620, 215, p.gold, 8) +
    around(12, 238, 480, 620, (x, y) => dot(x, y, 11, p.light)) +
    flower(480, 620, 78, p.gold, p.light) +
    around(6, 150, 480, 620, (x, y) => dot(x, y, 28, p.gold)),
  runner: (p: Paint): string =>
    path("M300 240 L660 240 L660 960 L480 1040 L300 960 Z", p.main) +
    line("M330 260 L330 945 L480 1010 L630 945 L630 260", p.gold, 10) +
    times(5, (i) => flower(480, 340 + i * 140, 44, p.light, p.gold)),
  toran: (p: Paint): string =>
    line("M170 380 Q480 440 790 380", p.gold, 16) +
    times(9, (i) => {
      const x = 200 + i * 70,
        y = 392 + 26 * (1 - ((i - 4) / 4) ** 2);
      return (
        path(
          `M${x} ${y} Q${x + 46} ${y + 110} ${x} ${y + 190} Q${x - 46} ${y + 110} ${x} ${y} Z`,
          i % 2 ? p.main : p.dark,
        ) + flower(x, y + 230, 20, p.gold, p.light)
      );
    }),
  gift: (p: Paint): string =>
    path("M250 520 L710 520 L710 940 L250 940 Z", p.main) +
    path("M225 440 L735 440 L735 540 L225 540 Z", p.dark) +
    path("M445 440 L515 440 L515 940 L445 940 Z", p.gold) +
    line("M480 440 Q340 280 330 390 Q340 440 480 440 Q620 440 630 390 Q620 280 480 440", p.gold, 18) +
    flower(345, 740, 34, p.light, p.gold) +
    flower(615, 740, 34, p.light, p.gold),
} satisfies Record<string, (p: Paint) => string>;

/** The word SAMPLE as strokes, because a server may have no fonts. */
const WORD =
  "M20 4 H4 V18 H20 V34 H2 M30 34 L40 4 L50 34 M34 23 H46 M60 34 V4 L71 22 L82 4 V34 M94 34 V4 H110 V19 H94 M120 4 V34 H136 M162 4 H146 V34 H162 M146 18 H159";
const GROUNDS = ["#f6efe3", "#efe9f0", "#eaf0ea", "#f5ebe8"];
export function draw(shape: Shape, color: string, seed: number): Promise<Buffer> {
  const main = /^#[0-9a-f]{6}$/i.test(color) ? color : "#a8324a",
    paint = { main, dark: mix(main, 0, 0.28), light: mix(main, 255, 0.55), gold: "#c99a2e" };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<rect width="${W}" height="${H}" fill="${GROUNDS[seed % GROUNDS.length]}"/><ellipse cx="480" cy="1060" rx="330" ry="26" fill="#000" opacity=".07"/>
${SHAPES[shape](paint)}<g transform="translate(398 1118)">${line(WORD, "#6b5d6e", 4)}</g></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
}
