import images from "../data/product-images.json";
import type { Game, Product } from "../types";

/** Image selection only. The catalog ID and game slug are stable across translations. */
export function productArt(game: Pick<Game, "slug">, product: Pick<Product, "id">): string | null {
  return (images as Record<string, string>)[`${game.slug}/${product.id}`] ?? null;
}
