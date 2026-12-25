import type { Route } from "@/middleware/router";
import assistant from "./assistant";
import catalog from "./catalog";
import demo from "./demo";
import purchasing from "./purchasing";
import clients from "./clients";
import config from "./config";
import checkout from "./checkout";
import site from "./site";
import reads, { orderById } from "./reads";
import sales from "./sales";
import settings from "./settings";
import suppliers from "./suppliers";
import website from "./website";
export const routes: Route[] = [
  ...suppliers,
  ...purchasing,
  ...catalog,
  ...sales,
  ...settings,
  ...reads,
  orderById,
  ...clients,
  ...config,
  ...site,
  ...checkout,
  ...website,
  ...assistant,
  ...demo,
];
