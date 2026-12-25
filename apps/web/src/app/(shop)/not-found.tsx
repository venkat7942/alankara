import Link from "next/link";
import Muggu, { diamond } from "@/components/shop/Muggu";
export default function NotFound() {
  return (
    <div className="s-in s-page">
      <h1>This page is not here</h1>
      <p className="s-lead">The product may have sold out for good, or the address has a typo.</p>
      <p className="row">
        <Link className="btn" href="/shop">
          See everything
        </Link>
        <Link href="/search">Search</Link>
      </p>
      <div style={{ width: "min(16rem, 60%)", color: "var(--brinjal)" }}>
        <Muggu dots={diamond(2)} />
      </div>
    </div>
  );
}
