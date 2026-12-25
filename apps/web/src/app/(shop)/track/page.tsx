import type { Metadata } from "next";
import { shop } from "@/client/site";
import FindOrder from "@/components/shop/FindOrder";
export const metadata: Metadata = {
  title: "Track an order",
  description: "Get a private link to your order by email.",
};
export default async function Track() {
  const s = await shop();
  return (
    <div className="s-in s-page">
      <h1>Track an order</h1>
      <p className="s-lead">
        Enter your order number and your email address. We send a private link to that address, so nobody else can open
        your order.
      </p>
      <FindOrder practice={s.practice} />
    </div>
  );
}
