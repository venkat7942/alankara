import type { Metadata } from "next";
import Cart from "@/components/shop/Cart";
export const metadata: Metadata = { title: "Your cart", robots: { index: false } };
export default function CartPage() {
  return (
    <div className="s-in s-page">
      <h1>Your cart</h1>
      <Cart />
    </div>
  );
}
