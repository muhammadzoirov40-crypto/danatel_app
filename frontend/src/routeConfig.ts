/**
 * 🧭 Танзими тарҳи роҳҳо.
 *
 * `hideChrome` сарлавҳаи умумӣ (Navbar) ва навигатсияи поёнӣ (BottomNav)-ро
 * пинҳон мекунад. Ин танҳо барои саҳифаҳои бозӣ истифода мешавад, то
 * саҳифаҳои дигар тағйир наёбанд.
 *
 * `/` — саҳифаи асосӣ (Home/каталог), аз ин рӯ сарлавҳа ва BottomNav дар он
 * НИГОҲ дошта мешаванд. Танҳо `/penalty` пурраэкран аст.
 */
export type RouteLayout = {
  hideChrome?: boolean;
};

export const ROUTE_LAYOUT: Record<string, RouteLayout> = {
  "/penalty": { hideChrome: true },
};

export function getRouteLayout(pathname: string): RouteLayout {
  const normalized =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (normalized === "/admin" || normalized.startsWith("/admin/")) {
    return { hideChrome: true };
  }
  return ROUTE_LAYOUT[normalized] ?? {};
}
