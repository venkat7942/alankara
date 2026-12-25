import { connect, createServer, type AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { env } from "@/config/env";
import { get } from "../support/api";
import { world, type World } from "../support/setup";

/** Every trip to the database costs the distance to it, so a page must not make many. A relay counts them. */
let w: World,
  trips = 0,
  close = () => {};
beforeAll(async () => {
  w = await world("alankara_speed");
  const real = new URL(process.env.DATABASE_URL!),
    relayed = new URL(real);
  const relay = createServer((near) => {
    const far = connect(Number(real.port), real.hostname);
    let asking = false;
    near.on("data", (d) => {
      if (!asking) trips++;
      asking = true;
      far.write(d);
    });
    far.on("data", (d) => {
      asking = false;
      near.write(d);
    });
    near.on("error", () => far.destroy()).on("close", () => far.destroy());
    far.on("error", () => near.destroy()).on("close", () => near.destroy());
  });
  await new Promise<void>((r) => relay.listen(0, "127.0.0.1", r));
  relayed.hostname = "127.0.0.1";
  relayed.port = String((relay.address() as AddressInfo).port);
  const holder = globalThis as unknown as { alankaraSql?: { end: () => Promise<void> } },
    direct = holder.alankaraSql;
  holder.alankaraSql = undefined;
  env().DATABASE_URL = relayed.href;
  close = () => {
    void holder.alankaraSql?.end();
    holder.alankaraSql = direct;
    relay.close();
  };
});
afterAll(async () => {
  close();
  await w?.stop();
});
it.each([
  ["/dashboard", 10],
  ["/options", 10],
])("%s needs few trips to the database", async (path, most) => {
  await get(w.boss, path); // opens the connection
  trips = 0;
  expect((await get(w.boss, path)).status).toBe(200);
  expect(trips).toBeLessThanOrEqual(most);
});
