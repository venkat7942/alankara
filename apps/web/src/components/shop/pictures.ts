/**
 * The two pictures of the house, for a home page that has none of its own yet. Museum pieces, free of rights, only
 * cropped and made smaller. The caption always says that they are not goods of this shop.
 */
export type HousePicture = { name: string; alt: string; caption: string; width: number; height: number };
/** CC0: commons.wikimedia.org, “Pair of earrings, northern India, 19th century, … Honolulu Academy of Arts”, by Hiart. */
export const EARRINGS: HousePicture = {
  name: "earrings",
  alt: "Two long gold earrings with crescents and hundreds of small pearls, on marigold cloth",
  caption: "Earrings, northern India, 19th century. Honolulu Museum of Art, not for sale.",
  width: 960,
  height: 1280,
};
/** Public domain: commons.wikimedia.org, “Necklace, Thanjavur, Tamil Nadu, India, 1800s AD, …”, DSC04959, by Daderot. */
export const NECKLACE: HousePicture = {
  name: "necklace",
  alt: "A pearl necklace with a wide pendant of rubies, emeralds and gold drops",
  caption: "Necklace, Thanjavur, 1800s. Dallas Museum of Art, not for sale.",
  width: 960,
  height: 1256,
};
