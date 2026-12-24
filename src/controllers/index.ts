import type { Route } from "@/middleware/router";
import catalog from "./catalog";
import purchasing from "./purchasing";
import sales from "./sales";
import settings from "./settings";
import suppliers from "./suppliers";
export const routes: Route[] = [...suppliers, ...purchasing, ...catalog, ...sales, ...settings];
