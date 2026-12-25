import Link from "next/link";
import ActionForm, { type Field } from "@/components/ActionForm";
import { Head, Section } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
export const metadata = { title: "Rules" };
export default async function Rules() {
  const actor = await staffPage(),
    admin = actor.roles.includes("admin"),
    s = (await api.get("/settings")).business.settings;
  const areas: [id: string, title: string, text: React.ReactNode, fields: Field[]][] = [
    [
      "purchasing",
      "Purchasing",
      "How much a supplier's bill may differ from the order before you are asked.",
      [
        {
          name: "settings.matchQuantityToleranceBp",
          label: "Bill quantity tolerance, %",
          type: "percent",
          value: s.matchQuantityToleranceBp,
          required: true,
        },
        {
          name: "settings.matchPriceToleranceBp",
          label: "Bill price tolerance, %",
          type: "percent",
          value: s.matchPriceToleranceBp,
          required: true,
        },
        {
          name: "settings.matchAmountToleranceMinor",
          label: "Ignore bill differences up to",
          type: "money",
          value: s.matchAmountToleranceMinor,
          required: true,
          help: "In the bill's own currency.",
        },
        {
          name: "settings.separateApprover",
          label: "A different person must approve orders, bills and credits",
          type: "checkbox",
          value: s.separateApprover,
          full: true,
        },
      ],
    ],
    [
      "inventory",
      "Inventory",
      "Units on the shelf, minus units held for orders and units you keep back, are what customers can buy.",
      [
        {
          name: "settings.lowStockAt",
          label: "Say that stock is low from this many units down",
          type: "number",
          min: 0,
          value: s.lowStockAt,
          required: true,
        },
        {
          name: "settings.agingDays",
          label: "Stock is old after, days",
          type: "number",
          min: 1,
          value: s.agingDays,
          required: true,
        },
      ],
    ],
    [
      "pricing",
      "Pricing",
      "Used for suggested prices and for what is left of each sale.",
      [
        {
          name: "settings.targetMarginBp",
          label: "Target contribution margin, %",
          type: "percent",
          value: s.targetMarginBp,
          required: true,
        },
        {
          name: "settings.channelFeeBp",
          label: "Payment fee, %",
          type: "percent",
          value: s.channelFeeBp,
          required: true,
        },
        {
          name: "settings.channelFeeFixedMinor",
          label: "Fixed fee per order, USD",
          type: "money",
          value: s.channelFeeFixedMinor,
          required: true,
        },
      ],
    ],
    [
      "website",
      "Website",
      <>
        What customers see about stock. Banners, menu and pages are under <Link href="/admin/website">Website</Link>.
      </>,
      [
        {
          name: "settings.soldOut",
          label: "When a product is sold out",
          type: "select",
          value: s.soldOut,
          required: true,
          options: [
            { value: "show", label: "Keep showing it, last in the list" },
            { value: "hide", label: "Hide it" },
          ],
        },
        {
          name: "settings.exactStock",
          label: "Show the exact number when stock is low",
          type: "checkbox",
          value: s.exactStock,
          full: true,
        },
      ],
    ],
    [
      "shipping",
      "Shipping",
      "Labels are bought through the provider under Connections.",
      [
        {
          name: "settings.domesticShippingMinor",
          label: "Shipping you pay per order, USD",
          type: "money",
          value: s.domesticShippingMinor,
          required: true,
        },
        {
          name: "settings.customerEmails",
          label: "Who emails customers",
          type: "select",
          value: s.customerEmails,
          required: true,
          options: [
            { value: "shopify", label: "Shopify" },
            { value: "alankara", label: "Alankara" },
          ],
        },
      ],
    ],
    [
      "returns",
      "Returns",
      "While this is empty, the website offers no return form.",
      [
        {
          name: "settings.returnDays",
          label: "Days in which a customer may ask for a return",
          type: "number",
          min: 1,
          value: s.returnDays,
        },
      ],
    ],
  ];
  return (
    <div className="stack wide">
      <Head title="Rules" />
      <nav className="tabs" aria-label="Areas">
        {areas.map(([id, title]) => (
          <a key={id} href={`#${id}`}>
            {title}
          </a>
        ))}
        <a href="#numbering">Numbering</a>
      </nav>
      {areas.map(([id, title, text, fields]) => (
        <section key={id} id={id} className="group">
          {admin ? (
            <ActionForm
              open
              intro={text}
              path="/settings/rules"
              method="PUT"
              label={title}
              submit={`Save ${title.toLowerCase()}`}
              fields={fields}
            />
          ) : (
            <p>Only an administrator can change these.</p>
          )}
        </section>
      ))}
      <Section title="Numbering">
        <p id="numbering">
          Purchase orders, shipments, receipts, bills, payments, sales orders, invoices and returns are numbered one
          after another with their year. A number is never used twice or changed, because Druthion Books and your
          suppliers refer to it. SKUs start with the letters of their <Link href="/admin/categories">category</Link>.
        </p>
      </Section>
    </div>
  );
}
