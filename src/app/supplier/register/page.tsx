import ActionForm from "@/components/ActionForm";
import { profileFields } from "@/components/supplierFields";
import { one, type Search } from "@/components/ui";
import { viewInvitation } from "@/services/suppliers";
import { AppError } from "@/utilities/errors";
export const metadata = { title: "Register as a supplier", referrer: "no-referrer" as const };
export default async function Register({ searchParams }: { searchParams: Promise<Search> }) {
  const token = one(await searchParams, "token"),
    invitation = await viewInvitation(token).catch((e) => {
      if (e instanceof AppError) return null;
      throw e;
    });
  if (!invitation)
    return (
      <main className="gate stack">
        <h1>This invitation is not valid</h1>
        <p>
          It may be old or already used. Ask us for a new link. If you registered before, <a href="/login">sign in</a>.
        </p>
      </main>
    );
  return (
    <main className="gate stack wide">
      <div className="stack tight">
        <h1>Register as a supplier</h1>
        <p>
          Your sign-in email is <span className="strong">{invitation.email}</span>.
        </p>
      </div>
      <ActionForm
        open
        path="/suppliers/register"
        label="Your business"
        submit="Register"
        go="/login?ready=1"
        body={{ token }}
        fields={[
          ...profileFields(invitation),
          {
            name: "password",
            label: "Choose a password",
            type: "password",
            required: true,
            help: "At least 10 characters.",
          },
        ]}
      />
    </main>
  );
}
