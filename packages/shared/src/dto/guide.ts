import { z } from "zod";
const s = z.string();
/** Something a person can do next. `href` is where it is done; the server checks again when it is pressed. */
export const guideAction = z.object({ key: s, label: s, reason: s, href: s });
export const guide = z.object({
  recordType: s,
  recordId: s,
  currentStatus: s,
  completedActivities: z.array(s),
  recommendedAction: guideAction.nullable(),
  secondaryActions: z.array(guideAction),
  blockingIssues: z.array(z.object({ message: s, href: s })),
  pendingActivities: z.array(s),
  /** Said when there is nothing to do, or when somebody else has to act first. */
  note: s,
});
export type GuideAction = z.infer<typeof guideAction>;
export type Guide = z.infer<typeof guide>;
/** One line of the dashboard: how many records wait for the same thing, and the list with exactly those. */
export const nextStep = z.object({
  key: s,
  list: s,
  needs: s,
  count: z.number(),
  label: s,
  action: s,
  href: s,
});
export type NextStep = z.infer<typeof nextStep>;
