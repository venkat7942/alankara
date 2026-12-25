import { env } from "@/config/env";
import { anthropic } from "./anthropic";
import { AiError, type AiAdapter } from "./types";
/** Another service is one more line here and one more file next to this one. */
const ADAPTERS: Record<string, AiAdapter> = { anthropic };
export function ai(): AiAdapter {
  const adapter = ADAPTERS[env().AI_PROVIDER];
  if (!env().AI_ENABLED || !env().AI_API_KEY) throw new AiError("not_set_up", "The assistant is not set up yet.");
  if (!adapter)
    throw new AiError("not_set_up", `There is no connection for the AI service "${env().AI_PROVIDER}". Use anthropic.`);
  return adapter;
}
export * from "./types";
