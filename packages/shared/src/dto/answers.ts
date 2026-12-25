import type { z } from "zod";
import { assistantAnswers } from "./assistant";
import { catalogAnswers } from "./catalog";
import { buyerAnswers, siteAnswers, websiteAnswers } from "./site";
import { demoAnswers, readinessAnswers } from "./demo";
import { rows } from "./rows";
import { me, staffAnswers } from "./staff";
import { supplierAnswers } from "./supplier";

/** The answer of every read, by path. The API checks against it, and the screens take their types from it. */
export const answers = {
  "/me": me,
  ...staffAnswers,
  ...supplierAnswers,
  ...catalogAnswers,
  ...siteAnswers,
  "/site/checkouts/:id": buyerAnswers["/site/checkouts/:id"],
  "/site/orders/:token": buyerAnswers["/site/orders/:token"],
  ...websiteAnswers,
  ...assistantAnswers,
  ...readinessAnswers,
  "/demo": demoAnswers["/demo"],
  "/demo/batches/:id": demoAnswers["/demo/batches/:id"],
};
export type ReadPath = keyof typeof answers;
export type Answer<P extends ReadPath> = z.output<(typeof answers)[P]>;
/** One table row as the API shows it. */
export type Row<T extends keyof typeof rows> = z.output<(typeof rows)[T]>;
