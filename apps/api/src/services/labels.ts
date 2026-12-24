import { connected } from "@/config/env";
import { shippo } from "@/integrations/shipping/adapter";
import { ProviderError, type Address } from "@/integrations/types";
import * as base from "@/repositories/base";
import { read, write } from "@/repositories/db";
import type { Actor } from "@alankara/shared/types/actor";
import { AppError, conflict, notFound } from "@/utilities/errors";
import { audit, requireRole } from "./common";

const need = () => {
  if (!connected.shipping())
    throw new AppError(
      409,
      "not_connected",
      "No label service is connected. Buy the label elsewhere and enter its tracking number.",
    );
};
export async function getRates(
  actor: Actor,
  id: string,
  size: { weight_g: number; length_cm: number; width_cm: number; height_cm: number },
) {
  requireRole(actor, "fulfillment");
  need();
  const d = await read(actor, async (tx) => {
    const f = await base.find(tx, "fulfillments", { id });
    if (!f) throw notFound("Parcel");
    const o = (await base.find(tx, "orders", { id: f.order_id }))!;
    return { o, w: (await base.find(tx, "warehouses", { id: o.warehouse_id }))! };
  });
  return shippo.rates({
    from: { name: d.w.name, ...(d.w.address as Address) },
    to: d.o.shipping_address as Address,
    weightGrams: size.weight_g,
    lengthCm: size.length_cm,
    widthCm: size.width_cm,
    heightCm: size.height_cm,
  });
}
/** Buys one label. The parcel is marked first, so a double click cannot pay twice. */
export async function buyLabel(
  actor: Actor,
  id: string,
  input: { rate_id: string; carrier: string; amount_minor: number },
) {
  requireRole(actor, "fulfillment");
  need();
  await write(actor, async (tx) => {
    const f = await base.lock(tx, "fulfillments", id, "Parcel");
    if (f.status !== "packed") throw conflict("Only a packed parcel needs a label.");
    if (f.label_external_id)
      throw conflict(
        f.label_url
          ? "This parcel already has a label."
          : "A label purchase is not confirmed yet. Check the label service before trying again.",
      );
    await base.update(tx, "fulfillments", id, {
      label_external_id: `pending:${input.rate_id}`,
      label_provider: "shippo",
    });
  });
  try {
    const label = await shippo.buy(input.rate_id);
    return await write(actor, async (tx) => {
      const f = await base.update(tx, "fulfillments", id, {
        label_external_id: label.externalId,
        label_url: label.labelUrl,
        tracking_number: label.trackingNumber,
        tracking_url: label.trackingUrl.startsWith("https://") ? label.trackingUrl : "",
        carrier: input.carrier,
        shipping_cost_minor: input.amount_minor,
      });
      await audit(tx, actor, "label.bought", "order", f.order_id, {
        parcel: f.number,
        amount_minor: input.amount_minor,
      });
      return f;
    });
  } catch (e) {
    if (e instanceof ProviderError && !e.retryable)
      await write(actor, (tx) =>
        base.update(tx, "fulfillments", id, { label_external_id: null, label_provider: "manual" }),
      );
    throw new AppError(502, "provider", (e as Error).message);
  }
}
