import sharp from "sharp";
/** A plain picture made here, so that no test needs a photo of somebody else. */
export const photo = (color: string) =>
  sharp({ create: { width: 1200, height: 1500, channels: 3, background: color } })
    .composite([
      {
        input: Buffer.from(
          `<svg width="1200" height="1500"><g fill="none" stroke="#fff" stroke-width="14" opacity=".55">${[180, 320, 460].map((r) => `<circle cx="600" cy="750" r="${r}"/>`).join("")}</g></svg>`,
        ),
      },
    ])
    .jpeg({ quality: 80 })
    .toBuffer();
