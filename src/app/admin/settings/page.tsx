import ActionForm, { type Field } from "@/components/ActionForm";
import { currencies, options, today, warehouses } from "@/components/options";
import { addressFields, addressText, day, Head, Section, Table, words } from "@/components/ui";
import { connected } from "@/config/env";
import { staffPage } from "@/middleware/session";
import * as base from "@/repositories/base";
import { read } from "@/repositories/db";
import * as views from "@/repositories/views";
import { business } from "@/services/common";
import { ROLES } from "@/types/actor";
export const metadata = { title: "Settings" };
const ROLE_HELP: Record<string, string> = {
  admin: "Administrator, everything",
  procurement: "Procurement, suppliers and purchasing",
  warehouse: "Warehouse, receiving and stock",
  sales: "Sales, products, prices and Shopify",
  fulfillment: "Fulfillment, packing and shipping",
  finance: "Finance, bills, payments and Books",
  auditor: "Auditor, read only",
};
export default async function SettingsPage() {
  const actor = await staffPage(),
    admin = actor.roles.includes("admin"),
    d = await read(actor, async (tx) => ({
      b: await business(tx),
      rates: await base.list(tx, "exchange_rates", {}, "rate_date", true, 10),
      warehouses: await base.list(tx, "warehouses", {}, "name"),
      bins: await views.binOptions(tx),
      people: await views.people(tx),
    })),
    s = d.b.settings,
    roles = ROLES.map((r) => ({ value: r, label: ROLE_HELP[r]! }));
  const fields: Field[] = [
    { name: "name", label: "Business name", value: d.b.name, required: true },
    { name: "legal_name", label: "Legal name, shown on invoices", value: d.b.legal_name },
    { name: "email", label: "Email", type: "email", value: d.b.email },
    { name: "phone", label: "Phone", value: d.b.phone },
    { name: "tax_id", label: "Tax ID", value: d.b.tax_id },
    ...addressFields(d.b.address),
    {
      name: "settings.targetMarginBp",
      label: "Target contribution margin, %",
      type: "percent",
      value: s.targetMarginBp,
      required: true,
    },
    {
      name: "settings.channelFeeBp",
      label: "Shopify payment fee, %",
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
    {
      name: "settings.domesticShippingMinor",
      label: "Shipping you pay per order, USD",
      type: "money",
      value: s.domesticShippingMinor,
      required: true,
    },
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
      name: "settings.agingDays",
      label: "Stock is old after, days",
      type: "number",
      min: 1,
      value: s.agingDays,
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
    {
      name: "settings.separateApprover",
      label: "A different person must approve orders, bills and credits",
      type: "checkbox",
      value: s.separateApprover,
      full: true,
    },
  ];
  return (
    <div className="stack wide">
      <Head title="Settings" />
      <Section title="Connections">
        <Table
          rows={
            [
              ["Shopify", connected.shopify(), "SHOPIFY_SHOP, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET"],
              ["Druthion Books", connected.books(), "BOOKS_EVENTS_URL, BOOKS_SIGNING_SECRET"],
              ["Shipping labels (Shippo)", connected.shipping(), "SHIPPO_API_TOKEN"],
              ["Email (Resend)", connected.email(), "RESEND_API_KEY, EMAIL_FROM"],
            ] as [string, boolean, string][]
          }
          id={(r) => r[0]}
          empty=""
          columns={[
            { label: "Service", cell: (r) => r[0] },
            {
              label: "Settings",
              cell: (r) =>
                r[1] ? <span className="good">Filled in</span> : <>Not set. Add {r[2]} to the environment.</>,
            },
          ]}
        />
      </Section>
      <Section title="Business">
        {admin ? (
          <ActionForm
            path="/settings/business"
            method="PUT"
            label="Edit business and rules"
            submit="Save settings"
            fields={fields}
          />
        ) : (
          <p>{d.b.name}</p>
        )}
        <p className="pre">{addressText(d.b.address)}</p>
      </Section>
      <Section title="Exchange rates">
        <p>
          US dollars for one unit of the currency. The rate on or before a document&apos;s date is stored with that
          document and never changes afterwards.
        </p>
        <Table
          rows={d.rates}
          id={(r) => r.id}
          empty="Add a rate for INR before the first purchase order."
          columns={[
            { label: "Date", cell: (r) => day(r.rate_date) },
            { label: "Currency", cell: (r) => r.currency },
            { label: "USD for one", right: true, cell: (r) => Number(r.usd_per_unit) },
          ]}
        />
        <div className="row">
          <ActionForm
            path="/settings/exchange-rates"
            label="Set a rate"
            submit="Save rate"
            fields={[
              {
                name: "currency",
                label: "Currency",
                type: "select",
                options: (await currencies(actor)).filter((c) => c.value !== "USD"),
                value: "INR",
                required: true,
              },
              { name: "rate_date", label: "Date", type: "date", value: today(), required: true },
              { name: "usd_per_unit", label: "USD for one unit", required: true, placeholder: "0.0119" },
            ]}
          />
          <ActionForm
            path="/settings/currencies"
            label="Add a currency"
            fields={[
              { name: "code", label: "Code", required: true, placeholder: "AED" },
              { name: "name", label: "Name", required: true },
            ]}
          />
        </div>
      </Section>
      <Section title="Warehouses">
        <Table
          rows={d.warehouses}
          id={(w) => w.id}
          empty="Add your US warehouse first."
          columns={[
            {
              label: "Warehouse",
              cell: (w) => (
                <>
                  {w.name} {w.is_default && <span className="pill">Default</span>}
                  <br />
                  <span className="soft">{w.code}</span>
                </>
              ),
            },
            { label: "Address", cell: (w) => <span className="pre">{addressText(w.address)}</span> },
            {
              label: "Bins",
              cell: (w) =>
                d.bins
                  .filter((b) => b.warehouse_id === w.id)
                  .map((b) => b.label.replace(`${w.code} `, ""))
                  .join(", "),
            },
          ]}
        />
        <div className="row">
          <ActionForm
            path="/settings/warehouses"
            label="Add warehouse"
            fields={[
              { name: "name", label: "Name", required: true },
              { name: "code", label: "Short code", required: true, placeholder: "PHX" },
              ...addressFields({ country: "US" }),
              { name: "is_default", label: "Use for new orders", type: "checkbox" },
            ]}
          />
          {d.warehouses.length > 0 && (
            <ActionForm
              path="/settings/bins"
              label="Add bin"
              fields={[
                {
                  name: "warehouse_id",
                  label: "Warehouse",
                  type: "select",
                  options: await warehouses(actor),
                  value: d.warehouses[0]?.id,
                  required: true,
                },
                { name: "rack", label: "Rack" },
                { name: "code", label: "Bin code", required: true },
              ]}
            />
          )}
        </div>
      </Section>
      {admin && (
        <Section title="People">
          <Table
            rows={d.people}
            id={(p) => p.user_id}
            empty=""
            columns={[
              {
                label: "Person",
                cell: (p) => (
                  <>
                    {p.full_name}
                    <br />
                    <span className="soft">{p.email}</span>
                  </>
                ),
              },
              { label: "Roles", cell: (p) => (p.active ? p.roles.map(words).join(", ") : "No access") },
              {
                label: "",
                cell: (p) => (
                  <ActionForm
                    path={`/staff/${p.user_id}`}
                    method="PUT"
                    label="Change"
                    submit="Save"
                    fields={[
                      {
                        name: "roles",
                        label: "Roles",
                        type: "checks",
                        options: options(
                          roles,
                          (r) => r.value,
                          (r) => r.label,
                        ),
                        value: p.roles,
                      },
                      { name: "active", label: "Can sign in", type: "checkbox", value: p.active },
                    ]}
                  />
                ),
              },
            ]}
          />
          <ActionForm
            path="/staff"
            label="Invite a person"
            submit="Create account"
            show="password_link"
            done="Account made. The email is sent when email is connected. You can also send this link yourself:"
            fields={[
              { name: "full_name", label: "Name", required: true },
              { name: "email", label: "Email", type: "email", required: true },
              { name: "roles", label: "Roles", type: "checks", options: roles },
            ]}
          />
        </Section>
      )}
    </div>
  );
}
