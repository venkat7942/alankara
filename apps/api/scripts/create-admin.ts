/** Makes the first administrator: npm run admin:create -- you@example.com "Your name". Prints a link to choose a password. */
import { env } from "@/config/env";
import { createLogin, passwordToken } from "@/integrations/supabase-admin";
import * as base from "@/repositories/base";
import * as common from "@/repositories/common";
import { database, write } from "@/repositories/db";
import { SYSTEM } from "@alankara/shared/types/actor";
const [email, name = "Administrator"] = process.argv.slice(2);
if (!email?.includes("@")) {
  console.error('Use: npm run admin:create -- you@example.com "Your name"');
  process.exit(1);
}
const address = email.toLowerCase();
const known = await write(SYSTEM, (tx) => base.find(tx, "profiles", { email: address }));
const id = known?.user_id ?? (await createLogin(address));
await write(SYSTEM, async (tx) => {
  await common.upsertProfile(tx, id, address, name);
  await common.replaceRoles(tx, id, ["admin"], null);
  await base.insert(tx, "audit_events", {
    actor_label: "setup script",
    action: "staff.invited",
    entity_type: "user",
    entity_id: id,
    details: { roles: ["admin"] },
  });
});
console.log(
  `Administrator ready. Choose a password here, the link works once:\n${env().APP_URL}/password?token=${await passwordToken(address)}`,
);
await database().end();
