/** Админские флаги, не влияющие на клиентский сайт. */
export const HIDE_LEGACY_CATALOG_MENU = "admin.hideLegacyCatalogMenu";

export function hideLegacyCatalogMenu(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const value = window.localStorage.getItem(HIDE_LEGACY_CATALOG_MENU);
    return value === null || value !== "false";
  } catch {
    return true;
  }
}
