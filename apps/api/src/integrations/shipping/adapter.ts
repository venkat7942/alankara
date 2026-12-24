import { env, providerUrl } from "@/config/env";
import { parseDecimal } from "@/utilities/money";
import { call, ProviderError, type Address, type ShippingProvider } from "../types";

const request = (path: string, body: object) =>
  call(
    providerUrl("shippo", "https://api.goshippo.com") + path,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `ShippoToken ${env().SHIPPO_API_TOKEN}` },
      body: JSON.stringify(body),
    },
    "Shippo",
  );
const address = (a: Address) => ({
  name: a.name ?? "",
  street1: a.line1 ?? "",
  street2: a.line2 ?? "",
  city: a.city ?? "",
  state: a.state ?? "",
  zip: a.postal_code ?? "",
  country: a.country ?? "US",
  phone: a.phone ?? "",
});
export const shippo: ShippingProvider = {
  async rates(p) {
    const { body } = await request("/shipments/", {
      address_from: address(p.from),
      address_to: address(p.to),
      async: false,
      parcels: [
        {
          weight: String(p.weightGrams),
          mass_unit: "g",
          length: String(p.lengthCm),
          width: String(p.widthCm),
          height: String(p.heightCm),
          distance_unit: "cm",
        },
      ],
    });
    const rates = (body.rates ?? []) as {
      object_id: string;
      provider: string;
      servicelevel: { name: string };
      amount: string;
      currency: string;
      estimated_days: number | null;
    }[];
    return rates
      .map((r) => ({
        id: r.object_id,
        provider: r.provider,
        service: r.servicelevel.name,
        amountMinor: parseDecimal(r.amount),
        currency: r.currency,
        days: r.estimated_days,
      }))
      .sort((a, b) => a.amountMinor - b.amountMinor);
  },
  async buy(rate) {
    const { body } = await request("/transactions/", { rate, label_file_type: "PDF_4x6", async: false });
    if (body.status !== "SUCCESS")
      throw new ProviderError(
        `Shippo did not make a label: ${
          ((body.messages ?? []) as { text?: string }[])
            .map((m) => m.text)
            .join("; ")
            .slice(0, 300) || String(body.status)
        }`,
        false,
      );
    return {
      externalId: String(body.object_id),
      trackingNumber: String(body.tracking_number),
      trackingUrl: String(body.tracking_url_provider ?? ""),
      labelUrl: String(body.label_url),
    };
  },
};
