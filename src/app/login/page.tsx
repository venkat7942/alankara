import { redirect } from "next/navigation";
import ActionForm from "@/components/ActionForm";
import Gate from "@/components/Gate";
import { one, type Search } from "@/components/ui";
import { currentActor } from "@/middleware/session";
export const metadata = { title: "Sign in" };
export default async function Login({ searchParams }: { searchParams: Promise<Search> }) {
  const s = await searchParams,
    actor = await currentActor();
  if (actor?.roles.length) redirect("/admin");
  if (actor?.supplierId) redirect("/supplier");
  return (
    <main className="gate stack wide">
      <div className="stack">
        <h1>Angadi Commerce</h1>
        <p>For our team and our suppliers.</p>
        {one(s, "ready") && <p className="good">Your password is set. Sign in with it.</p>}
        <Gate
          to="/auth/sign-in"
          button="Sign in"
          fields={[
            { name: "email", label: "Email", type: "email", auto: "username" },
            { name: "password", label: "Password", type: "password", auto: "current-password" },
          ]}
        />
      </div>
      <ActionForm
        path="/password-resets"
        label="Forgot your password?"
        submit="Email me a link"
        done="If that email has an account, a link is on its way."
        fields={[{ name: "email", label: "Email", type: "email", required: true }]}
      />
    </main>
  );
}
