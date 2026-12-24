import "server-only";
import type { Actor } from "@alankara/shared/types/actor";
import { tokenOwner } from "@/integrations/supabase-admin";
import { loadActor } from "@/services/admin";

/** Who is asking, from a verified sign-in token. Roles come from our database on every request, never from the token. */
export async function actorByToken(token: string): Promise<Actor | null> {
  const owner = await tokenOwner(token).catch(() => null);
  return owner && loadActor(owner.id, owner.email);
}
