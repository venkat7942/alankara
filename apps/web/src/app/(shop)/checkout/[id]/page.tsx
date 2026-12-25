import type { Metadata } from "next";
import { shop, site } from "@/client/site";
import Paid from "@/components/shop/Paid";
export const metadata: Metadata = { title: "Your order", robots: { index: false }, referrer: "no-referrer" };
export default async function AfterCheckout({ params }: { params: Promise<{ id: string }> }) {
  const [c, s] = await Promise.all([site("/site/checkouts/:id", (await params).id), shop()]);
  return (
    <div className="s-in s-page">
      <Paid first={c} email={s.email} />
    </div>
  );
}
