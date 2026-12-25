import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { site } from "@/client/site";
import PracticeForm from "@/components/shop/PracticeForm";
export const metadata: Metadata = { title: "Practice checkout", robots: { index: false }, referrer: "no-referrer" };
export default async function PracticeCheckout({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params,
    c = await site("/site/checkouts/:id", id);
  if (c.status === "paid" || c.provider !== "practice") redirect(`/checkout/${id}`);
  return (
    <div className="s-in s-page">
      <h1>Practice checkout</h1>
      {c.status === "expired" ? (
        <div className="s-none">
          <p>This checkout was open for too long and has closed. Your cart is still here.</p>
          <Link href="/cart">Go back to your cart</Link>
        </div>
      ) : (
        <PracticeForm c={c} />
      )}
    </div>
  );
}
