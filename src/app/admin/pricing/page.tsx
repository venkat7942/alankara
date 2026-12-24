import Link from "next/link";
import ActionForm from "@/components/ActionForm";
import PriceCalculator from "@/components/PriceCalculator";
import { Head, Section, Table, usd } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Pricing" };
export default async function Pricing() {
  const actor = await staffPage(),
    { rows, settings: s } = await api.get("/pricing"),
    costed = rows.filter((r) => r.cost !== null),
    canSet = actor.roles.some((r) => ["admin", "sales"].includes(r));

  return (
    <div className="stack wide">
      <Head title="Pricing" />
      {costed.length ? (
        <PriceCalculator
          canSet={canSet}
          variants={costed.map((r) => ({ value: r.variant_id, label: `${r.sku}, ${r.name}` }))}
          defaults={{
            margin: s.targetMarginBp,
            discount: 0,
            fee: s.channelFeeBp,
            fixed: s.channelFeeFixedMinor,
            shipping: s.domesticShippingMinor,
          }}
        />
      ) : (
        <p>Receive stock first. Its landed cost is what prices are built on.</p>
      )}
      <Section title="Prices and margins">
        <Table
          rows={rows}
          id={(r) => r.variant_id}
          empty="No products yet."
          columns={[
            {
              label: "Product",
              cell: (r) => (
                <>
                  <Link href={`/admin/products/${r.product_id}`}>{r.name}</Link>
                  <br />
                  <span className="soft">{r.sku}</span>
                </>
              ),
            },
            { label: "On hand", right: true, cell: (r) => r.on_hand },
            {
              label: "Landed cost",
              right: true,
              cell: (r) => (
                <>
                  {usd(r.cost)}
                  <br />
                  <span className="soft">{r.cost && (r.final ? "final" : "estimated")}</span>
                </>
              ),
            },
            { label: "Price", right: true, cell: (r) => usd(r.price_minor) || <span className="error">Not set</span> },
            { label: "Left per unit", right: true, cell: (r) => usd(r.contribution_minor) },
            {
              label: "Margin",
              right: true,
              cell: (r) =>
                r.contribution_margin_bp !== null && (
                  <span className={r.contribution_margin_bp < 0 ? "error" : ""}>
                    {(r.contribution_margin_bp / 100).toFixed(1)}%
                  </span>
                ),
            },
            {
              label: "",
              cell: (r) =>
                canSet && (
                  <ActionForm
                    path={`/variants/${r.variant_id}/price`}
                    method="PUT"
                    label="Set price"
                    done="Price set."
                    fields={[
                      {
                        name: "price_minor",
                        label: "Price in USD",
                        type: "money",
                        required: true,
                        value: r.price_minor,
                      },
                      { name: "reason", label: "Reason (optional)" },
                    ]}
                  />
                ),
            },
          ]}
        />
      </Section>
    </div>
  );
}
