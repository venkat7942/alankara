import type { Metadata, Viewport } from "next";
import "@fontsource/tiro-telugu/400.css";
import "@fontsource-variable/anek-telugu";
import "./globals.css";
export const metadata: Metadata = {
  title: { default: "Angadi Commerce", template: "%s | Angadi Commerce" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#45133f" };
export const dynamic = "force-dynamic";
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
