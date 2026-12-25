"use client";
import type { Answer } from "@alankara/shared/dto/answers";
import { detailProblems } from "@/components/details";
import { detailsStep } from "@/components/detailsStep";
import DraftSteps, { type Problem } from "@/components/DraftSteps";
import { Num, Pick, Text } from "@/components/inputs";
import type { SupplierData } from "./data";

type Config = Answer<"/config/:entity">;
const PLACE = [
  ["line1", "Address"],
  ["city", "City"],
  ["state", "State"],
  ["postal_code", "PIN or postal code"],
] as const;
export default function SupplierForm({
  first,
  draft,
  config,
  currencies,
  id,
}: {
  first: SupplierData;
  draft: Answer<"/drafts/:id"> | null;
  config: Config;
  currencies: { value: string; label: string }[];
  /** The supplier being changed; nothing for a new one. */
  id?: string;
}) {
  const problems = (d: SupplierData): Problem[] => [
    ...(d.name.trim()
      ? []
      : [
          {
            step: "business",
            field: "name",
            label: "Business name",
            message: "Enter the name of the shop or business.",
          },
        ]),
    ...(d.email && !/^\S+@\S+\.\S+$/.test(d.email)
      ? [{ step: "contact", field: "email", label: "Email", message: "Check this email address." }]
      : []),
    ...(d.phone || d.email
      ? []
      : [
          {
            step: "contact",
            field: "phone",
            label: "Phone or email",
            message: "Without one of these you cannot reach them from here.",
            severity: "warning" as const,
          },
        ]),
    ...detailProblems("details", config.fields, d.details),
  ];
  return (
    <DraftSteps<SupplierData>
      kind="supplier"
      heading={id ? `Change ${first.name}` : "Add a supplier"}
      first={first}
      draft={draft}
      title={(d) => d.name || "New supplier"}
      problems={problems}
      back={id ? [`/admin/suppliers/${id}`, first.name] : ["/admin/suppliers", "Suppliers"]}
      stepOf={(p) =>
        p.startsWith("details")
          ? "details"
          : /^(payment|default)/.test(p)
            ? "terms"
            : /^(email|phone|contact|address|country)/.test(p)
              ? "contact"
              : "business"
      }
      finish={{
        label: id ? "Save supplier" : "Add supplier",
        method: id ? "PUT" : "POST",
        path: id ? `/suppliers/${id}` : "/suppliers",
        body: (d) => ({ ...d, payment_terms_days: d.payment_terms_days ?? 0 }),
        go: (r) => `/admin/suppliers/${r.id}`,
      }}
      steps={[
        {
          key: "business",
          label: "Business",
          body: ({ data, set, errors }) => (
            <div className="fields">
              <Text
                name="name"
                label="Business name"
                required
                value={data.name}
                change={(name) => set({ name })}
                error={errors.name}
                max={200}
              />
              <Text
                name="legal_name"
                label="Legal name, if it is different"
                value={data.legal_name}
                change={(legal_name) => set({ legal_name })}
                error={errors.legal_name}
                max={200}
              />
              <Text
                name="tax_registration"
                label="GST number"
                value={data.tax_registration}
                change={(tax_registration) => set({ tax_registration })}
                error={errors.tax_registration}
                max={60}
              />
            </div>
          ),
          facts: (d) => [
            ["Name", d.name],
            ["Legal name", d.legal_name],
            ["GST number", d.tax_registration],
          ],
        },
        {
          key: "contact",
          label: "Contact",
          body: ({ data, set, errors }) => (
            <div className="fields">
              <Text
                name="contact_name"
                label="Person"
                value={data.contact_name}
                change={(contact_name) => set({ contact_name })}
                error={errors.contact_name}
              />
              <Text
                name="phone"
                label="Phone"
                type="tel"
                value={data.phone}
                change={(phone) => set({ phone })}
                error={errors.phone}
                max={40}
              />
              <Text
                name="email"
                label="Email"
                type="email"
                value={data.email}
                change={(email) => set({ email: email.trim() })}
                error={errors.email}
                help="Only needed if they will sign in to see their orders."
              />
              {PLACE.map(([k, label]) => (
                <Text
                  key={k}
                  name={`address.${k}`}
                  label={label}
                  value={data.address[k] ?? ""}
                  change={(v) => set({ address: { ...data.address, [k]: v } })}
                  error={errors[`address.${k}`]}
                />
              ))}
              <Text
                name="country"
                label="Country, two letters"
                value={data.country}
                change={(v) => set({ country: v.toUpperCase() })}
                error={errors.country}
                max={2}
              />
            </div>
          ),
          facts: (d) => [
            ["Person", d.contact_name],
            ["Phone", d.phone],
            ["Email", d.email],
            [
              "Address",
              PLACE.map(([k]) => d.address[k])
                .filter(Boolean)
                .join(", "),
            ],
          ],
        },
        {
          key: "terms",
          label: "Payment terms",
          body: ({ data, set, errors }) => (
            <div className="fields">
              <Pick
                name="default_currency"
                label="Currency"
                value={data.default_currency}
                change={(default_currency) => set({ default_currency })}
                options={currencies}
                error={errors.default_currency}
              />
              <Num
                name="payment_terms_days"
                label="Days to pay a bill"
                value={data.payment_terms_days}
                change={(payment_terms_days) => set({ payment_terms_days })}
                error={errors.payment_terms_days}
                help="0 means at once. It fills in the due date of their bills."
              />
              <Text
                name="payment_terms"
                label="Terms in words"
                full
                value={data.payment_terms}
                change={(payment_terms) => set({ payment_terms })}
                error={errors.payment_terms}
                placeholder="30% advance, the rest after checking"
              />
            </div>
          ),
          facts: (d) => [
            ["Currency", d.default_currency],
            ["Days to pay", String(d.payment_terms_days ?? 0)],
            ["Terms", d.payment_terms],
          ],
        },
        ...detailsStep<SupplierData>(config),
      ]}
    />
  );
}
