import type { Metadata } from "next";
import Kept from "@/components/shop/Kept";
export const metadata: Metadata = { title: "Wishlist", robots: { index: false } };
export default function Wishlist() {
  return (
    <div className="s-in s-page">
      <h1>Your wishlist</h1>
      <div className="s-found">
        <Kept what="wishlist" />
      </div>
    </div>
  );
}
