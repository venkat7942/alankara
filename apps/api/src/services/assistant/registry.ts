import type { Actor } from "@alankara/shared/types/actor";
import doing from "./doing";
import forms from "./forms";
import type { Action } from "./kit";
import looking from "./looking";

/** Everything the assistant can do. What is not in this list does not exist for it. */
export const ACTIONS: Action[] = [...looking, ...forms, ...doing];
const byName = new Map(ACTIONS.map((a) => [a.name, a]));
export const actionOf = (name: string) => byName.get(name);
/** The service behind each action checks again; this only keeps an action a person may not use out of sight. */
export const mayUse = (actor: Actor, a: Action) =>
  actor.roles.includes("admin") ||
  (a.level === "read" && actor.roles.includes("auditor")) ||
  (a.roles ? a.roles.some((r) => actor.roles.includes(r)) : actor.roles.length > 0);
