import { z } from "zod";
import { homeSection } from "@alankara/shared/dto/site";
import { nullable, required, text } from "./fields";

const link = z
  .string()
  .trim()
  .max(300)
  .regex(
    /^(\/(?!\/)\S*|https:\/\/\S+|mailto:\S+@\S+|tel:\+?[\d-]+)?$/,
    "Use an address of this website, or one that starts with https://.",
  );
const links = z.array(
  z.object({ label: required("the text of the link", 60), link: link.min(1, "Choose where the link goes.") }),
);
const moment = nullable(z.iso.datetime({ offset: true }));
/** A picture uploaded for the website: site/<document id>. */
export const picture = z.string().regex(/^(site\/[0-9a-f-]{36})?$/, "Upload the picture again.");
/** What each kind of website part may hold. The website reads only these shapes. */
export const PARTS = {
  home: z.object({
    sections: z
      .array(
        homeSection.extend({
          id: z.string().regex(/^[a-z0-9-]{1,40}$/),
          title: required("the heading", 120),
          text: text(600),
          button: text(40),
          link: link.default(""),
          image: picture.default(""),
          collection: z.string().max(80).default(""),
        }),
      )
      .max(20),
  }),
  announcement: z
    .object({ text: text(200), link: link.default(""), from: moment, to: moment, hidden: z.boolean().default(false) })
    .refine((v) => !v.from || !v.to || v.from < v.to, { path: ["to"], message: "The end must be after the start." }),
  navigation: z.object({ links: links.max(12) }),
  footer: z.object({ text: text(600), links: links.max(20), social: links.max(10) }),
  filters: z.object({ order: z.array(z.string().max(41)).max(100), hidden: z.array(z.string().max(41)).max(100) }),
  page: z.object({ title: required("the title", 120), body: text(30_000) }),
} as const;
export const part = z.object({ data: z.record(z.string(), z.unknown()) });
export const publishParts = z.object({ keys: z.array(z.string().max(40)).min(1).max(40), note: text(500) });
