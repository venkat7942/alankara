import ActionForm, { type Field } from "@/components/ActionForm";
import { choices } from "@/components/options";
import { today } from "@alankara/shared/utilities/dates";
import { addressFields, addressText, day, Head, Section, Table, words } from "@/components/ui";
import { api } from "@/client/api";
import { staffPage } from "@/client/session";
import { ROLES } from "@alankara/shared/types/actor";
export const metadata = { title: "Business" };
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
    [d, { currencies }] = await Promise.all([api.get("/settings"), choices()]),
    roles = ROLES.map((r) => ({ value: r, label: ROLE_HELP[r]! }));
  const fields: Field[] = [
    { name: "name", label: "Business name", value: d.business.name, required: true },
    { name: "legal_name", label: "Legal name, shown on invoices", value: d.business.legal_name },
    { name: "email", label: "Email", type: "email", value: d.business.email },
    { name: "phone", label: "Phone", value: d.business.phone },
    { name: "tax_id", label: "Tax ID", value: d.business.tax_id },
    ...addressFields(d.business.address),
  ];
  return (
    <div className="stack wide">
      <Head title="Business" />
      <Section title="Profile">
        {admin ? (
          <ActionForm
            path="/settings/business"
            method="PUT"
            label="Edit business profile"
            body={{ settings: {} }}
            submit="Save profile"
            fields={fields}
          />
        ) : (
          <p>{d.business.name}</p>
        )}
        <p className="pre">{addressText(d.business.address)}</p>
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
                options: currencies.filter((c) => c.value !== "USD"),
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
                        options: roles,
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
