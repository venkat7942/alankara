import Gate from "@/components/Gate";
import { one, type Search } from "@/components/ui";
export const metadata = { title: "Choose a password", referrer: "no-referrer" as const };
export default async function Password({ searchParams }: { searchParams: Promise<Search> }) {
  const token = one(await searchParams, "token");
  return (
    <main className="gate stack">
      <h1>Choose a password</h1>
      {token ? (
        <Gate
          to="/auth/password"
          button="Save password"
          extra={{ token }}
          fields={[
            { name: "password", label: "New password, at least 10 characters", type: "password", auto: "new-password" },
          ]}
        />
      ) : (
        <p>Open this page from the link in your email.</p>
      )}
    </main>
  );
}
