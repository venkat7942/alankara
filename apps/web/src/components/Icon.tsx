/** Line icons, drawn on a 24 unit grid. The words next to an icon carry the meaning, so screen readers skip it. */
const PATHS: Record<string, string> = {
  dashboard: "M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z",
  orders: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  suppliers:
    "M4 10l1.5-6h13L20 10M4 10v10h16V10M4 10a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M10 20v-5h4v5",
  inventory: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  logistics: "M3 6h11v10H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17.5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  shopify: "M5 8h14l1 13H4zM9 11V7a3 3 0 0 1 6 0v4",
  reports: "M4 20h16M7 17v-6M12 17V5M17 17v-9",
  settings:
    "M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  ask: "M4 5h16v11h-9l-5 4v-4H4zM8 9h8M8 12h5",
  sales: "M4 16l5-5 4 4 7-8M15 7h5v5",
  bills: "M4 6h16v12H4zM4 10h16M8 14h3",
  low: "M12 4l9 16H3zM12 10v4M12 17v.5",
};
export default function Icon({ name }: { name: string }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
