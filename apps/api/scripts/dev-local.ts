/**
 * npm run dev: Alankara on this computer with its own database, sign-in and files, all inside the folder .local.
 * It never reads the address of a hosted project. `npm run dev -- --reset` starts again from nothing.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";
import postgres from "postgres";
import { isLocal } from "@/config/env";
import { Providers } from "../tests/support/providers";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url)),
  HOME = process.env.LOCAL_DATA_DIR || join(ROOT, ".local"),
  PORTS = {
    web: Number(process.env.WEB_PORT || 3000),
    api: Number(process.env.API_PORT || 4000),
    database: 54329,
    stand: 54330,
  },
  OWNER = { email: "owner@alankara.test", password: "practice-1234" };
const say = (text: string) => console.log(`[local] ${text}`);
const stopWith = (text: string): never => {
  console.error(`\n[local] ${text}\n`);
  process.exit(1);
};
const free = (port: number) =>
  new Promise<boolean>((done) => {
    const s = createServer()
      .once("error", () => done(false))
      .once("listening", () => s.close(() => done(true)))
      .listen(port);
  });

if (process.argv.includes("--reset")) {
  rmSync(HOME, { recursive: true, force: true });
  say("The local data was removed. Starting again.");
}
for (const [what, port] of Object.entries(PORTS))
  if (!(await free(port)))
    stopWith(`Port ${port} (${what}) is in use. Another copy of the app is probably still running: stop it first.`);
mkdirSync(join(HOME, "files"), { recursive: true });

// 1. The database. LOCAL_DATABASE_URL may name another Postgres on this computer, never a remote one.
let server = process.env.LOCAL_DATABASE_URL,
  pg: EmbeddedPostgres | undefined;
if (server && !isLocal(server)) stopWith("LOCAL_DATABASE_URL must be a database on this computer.");
if (!server) {
  pg = new EmbeddedPostgres({
    databaseDir: join(HOME, "db"),
    port: PORTS.database,
    user: "postgres",
    password: "local",
    persistent: true,
    createPostgresUser: process.platform === "linux" && process.getuid?.() === 0,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
    onError: (e) => /FATAL|PANIC/.test(String(e)) && console.error(String(e)),
  });
  if (!existsSync(join(HOME, "db", "PG_VERSION"))) {
    say("Preparing a private database. This happens once.");
    await pg.initialise();
  }
  await pg.start();
  server = `postgres://postgres:local@localhost:${PORTS.database}/postgres`;
}
const admin = postgres(server, { max: 1, onnotice: () => {} });
const fresh = !(await admin`select 1 from pg_database where datname = 'alankara_local'`).length;
if (fresh) await admin.unsafe("create database alankara_local");
await admin.end();
const address = new URL(server);
address.pathname = "/alankara_local";
const sql = postgres(address.href, { max: 2, onnotice: () => {} });
if (fresh)
  await sql.unsafe(readFileSync(new URL("../tests/support/supabase-stub.sql", import.meta.url), "utf8")).simple();
await sql`create schema if not exists local`;
await sql`create table if not exists local.migrations (name text primary key, applied_at timestamptz not null default now())`;
const folder = join(ROOT, "supabase", "migrations"),
  done = new Set((await sql`select name from local.migrations`).map((r) => r.name as string));
for (const name of readdirSync(folder).sort()) {
  if (done.has(name)) continue;
  await sql.begin(async (tx) => {
    await tx.unsafe(readFileSync(join(folder, name), "utf8")).simple();
    await tx`insert into local.migrations (name) values (${name})`;
  });
  say(`Applied ${name}`);
}
await sql`update businesses set is_demo = true`;

// 2. Sign-in, files and email, played by a small server on this computer. Nothing leaves it.
const stand = new Providers(),
  people = join(HOME, "people.json"),
  onDisk = (key: string) => join(HOME, "files", encodeURIComponent(key));
stand.files.get = (key) =>
  existsSync(onDisk(key))
    ? { body: readFileSync(onDisk(key)), type: readFileSync(`${onDisk(key)}.type`, "utf8") }
    : undefined;
stand.files.has = (key) => existsSync(onDisk(key));
stand.files.set = (key, file) => {
  writeFileSync(onDisk(key), file.body);
  writeFileSync(`${onDisk(key)}.type`, file.type);
  return stand.files;
};
stand.files.delete = (key) => {
  rmSync(onDisk(key), { force: true });
  rmSync(`${onDisk(key)}.type`, { force: true });
  return true;
};
if (existsSync(people)) for (const u of JSON.parse(readFileSync(people, "utf8"))) stand.users.set(u.email, u);
const keepPeople = () => writeFileSync(people, JSON.stringify([...stand.users.values()]));
stand.createUserHook = async (id, email) => {
  await sql`insert into auth.users (id, email) values (${id}, ${email})`;
};
stand.emails.push = (...mails) => {
  for (const m of mails)
    say(
      `Practice email, not sent. To ${m.to}: ${m.subject} ${[...String(m.html).matchAll(/href="([^"]+)"/g)].map((x) => x[1]).join(" ")}`,
    );
  return 0;
};
await stand.start(PORTS.stand);
if (!stand.users.has(OWNER.email)) {
  const known = await sql`select id from auth.users where email = ${OWNER.email}`,
    id = known[0]?.id ?? (await sql`insert into auth.users (email) values (${OWNER.email}) returning id`)[0]!.id;
  stand.users.set(OWNER.email, { id, ...OWNER });
  await sql`insert into profiles (user_id, email, full_name) values (${id}, ${OWNER.email}, 'Practice owner') on conflict do nothing`;
  await sql`insert into staff_roles (user_id, role) values (${id}, 'admin') on conflict do nothing`;
}
if (!(await sql`select 1 from warehouses`).length) {
  const [w] =
    await sql`insert into warehouses (code, name, address, is_default) values ('PHX', 'Phoenix practice warehouse', ${sql.json({ line1: "100 Sample St", city: "Phoenix", state: "AZ", postal_code: "85001", country: "US" })}, true) returning id`;
  await sql`insert into bins (warehouse_id, code) values (${w!.id}, 'MAIN')`;
  await sql`insert into exchange_rates (currency, rate_date, usd_per_unit) values ('INR', '2026-01-01', 0.0115) on conflict do nothing`;
}
keepPeople();
setInterval(keepPeople, 5000).unref();

// 3. Both apps. Every address and key is given here, so nothing from .env.local is used, except the assistant's own.
const url = (port: number) => `http://localhost:${port}`,
  shared = {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: stand.url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local",
    API_URL: url(PORTS.api),
    APP_URL: url(PORTS.web),
    LOCAL_PRACTICE: "yes",
  },
  api = {
    ...shared,
    DATABASE_URL: address.href,
    SUPABASE_SECRET_KEY: "sb_secret_local_practice",
    CRON_SECRET: "local-practice-only",
    RESEND_API_KEY: "practice",
    EMAIL_FROM: "practice@alankara.test",
    TEST_PROVIDER_URL: stand.url,
    // A key in .env.local is for the real service, not for the stand-in.
    AI_URL: process.env.AI_URL || "https://api.anthropic.com",
    USE_HOSTED_DATABASE: "",
    SHOPIFY_SHOP: "",
    SHOPIFY_CLIENT_ID: "",
    SHOPIFY_CLIENT_SECRET: "",
    BOOKS_EVENTS_URL: "",
    BOOKS_SIGNING_SECRET: "",
    SHIPPO_API_TOKEN: "",
  };
const next = join(ROOT, "node_modules", "next", "dist", "bin", "next"),
  apps = (["api", "web"] as const).map((app) =>
    spawn(process.execPath, [next, "dev", "-p", String(PORTS[app])], {
      cwd: join(ROOT, "apps", app),
      env: app === "api" ? api : shared,
      stdio: "inherit",
    }),
  );
let stopping = false;
const stop = async (code: number) => {
  if (stopping) return;
  stopping = true;
  keepPeople();
  apps.forEach((a) => a.kill());
  stand.stop();
  await sql.end({ timeout: 2 });
  await pg?.stop();
  process.exit(code);
};
apps.forEach((a) => a.on("exit", (code) => void stop(code ?? 0)));
process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));
say(`Admin: ${url(PORTS.web)}/admin   Sign in with ${OWNER.email} and ${OWNER.password}`);
say(`This is practice data in ${HOME}. Your real Supabase project is not used.`);
