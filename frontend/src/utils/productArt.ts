import images from "../data/product-images.json";
import type { Game, Product } from "../types";

type ProductArtInput = Pick<Product, "id" | "name" | "amount" | "sku">;

const genericImages = images as Record<string, string>;

/** Иконкаҳои тасдиқшудаи маҳаллии Donatov барои бастаҳои Free Fire. */
const ffAsset = (name: string): string => `/assets/ff/${name}.webp?v=20261221blue`;
const bsAsset = (name: string): string => `/assets/bs/${name}.webp?v=20261220a`;
const pubgAsset = (name: string): string => `/assets/pubg/${name}.webp?v=20261220a`;
const robloxAsset = (amount: number): string => `/assets/roblox/roblox-robux-${amount}.png?v=20261221-roblox-icons-v3`;
const arenaAsset = (name: string): string => `/assets/arena-breakout/${name}.png?v=20261224-arena-icons-v1`;

// Ин ID-ҳо аз каталоги Arena Breakout гирифта шудаанд. Танҳо тасвирҳои дақиқи
// маҳаллии бозӣ истифода мешаванд; маҳсулоти бе тасвири мувофиқ ба нишонаи
// эҳтиётии PackList мегузаранд, то бо расми қуттӣ ё номинали дигар омехта нашаванд.
const ARENA_BREAKOUT_ART_BY_ID: Record<number, string> = {
  5348: "beginner-select",
  6255: "beginner-select",
  5357: "advanced-battle-pass",
  5358: "premium-battle-pass",
  6249: "bonds-60",
  38: "bonds-60",
  6250: "bonds-310",
  6251: "bonds-630",
  6252: "bonds-1580",
  6253: "bonds-3200",
  6254: "bonds-6500",
};

function arenaBreakoutArt(product: ProductArtInput): string | null {
  const asset = ARENA_BREAKOUT_ART_BY_ID[Number(product.id)];
  return asset ? arenaAsset(asset) : null;
}

// Роблокс: пайвасткунӣ аз рӯи ID-и маҳсулот аст, на аз рӯи ҷойи он дар рӯйхат.
// Агар провайдер номи SKU-ро каме дигар фиристад, amount ҳамчун фолбэки маҳдуд истифода мешавад.
const ROBLOX_ART_BY_ID: Record<number, number> = {
  193: 10, 194: 20, 195: 30, 196: 40, 197: 50,
  198: 100, 199: 200, 200: 300, 201: 400, 202: 500,
  203: 600, 204: 700, 205: 800, 206: 900, 207: 1000,
  208: 2000, 209: 5000,
};

const FF_DIAMOND_TIERS: Record<number, string> = {
  100: "diamond-110",
  110: "diamond-110",
  310: "diamond-341",
  341: "diamond-341",
  520: "diamond-572",
  572: "diamond-572",
  1060: "diamond-1166",
  1166: "diamond-1166",
  2180: "diamond-2398",
  2398: "diamond-2398",
  5600: "diamond-6160",
  6160: "diamond-6160",
};

/**
 * Иконкаҳои воқеии каталоги Toplane B2B.  Инҳо аз иконкаҳои FireLoot ҷудоанд:
 * FireLoot 110/341/572... файли `assets/ff/diamond-*` дорад, B2B 100/310/520...
 * бошад файли `images/ff/dia-*`-и худиро истифода мебарад.
 */
const FF_B2B_ART_BY_ID: Record<number, string> = {
  6650: "/images/ff/dia-100.webp",
  6651: "/images/ff/dia-310.webp",
  6652: "/images/ff/dia-520.webp",
  6653: "/images/ff/dia-1060.webp",
  6654: "/images/ff/dia-2180.webp",
  6655: "/images/ff/dia-5600.webp",
  6656: "/images/ff/voucher-week.webp",
  6657: "/images/ff/voucher-month.webp",
};

function normalized(value: string | null | undefined): string {
  return (value ?? "").toLocaleLowerCase().replace(/[_-]+/g, " ");
}

function numberFromProduct(product: ProductArtInput): number | null {
  const amount = Number(product.amount);
  if (Number.isFinite(amount) && amount > 0) return amount;
  const match = `${product.name} ${product.sku ?? ""}`.match(/\d+(?:[.,]\d+)?/);
  if (!match) return null;
  const parsed = Number(match[0].replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function freeFireArt(product: ProductArtInput): string | null {
  const text = normalized(`${product.name} ${product.sku ?? ""}`);

  // Тартиб муҳим аст: аввал навъи маҳсулот, баъд рақами номинал.
  const hasBundleMultiplier = /\b[2-5]x\b/.test(text) || text.includes("+");
  const looksLikeVoucher =
    text.includes("voucher") ||
    text.includes("membership") ||
    text.includes("ваучер") ||
    (!hasBundleMultiplier && (text.includes("weekly") || text.includes("monthly")));
  if (looksLikeVoucher && !hasBundleMultiplier) {
    if (text.includes("lite") || text.includes("лайт")) return "/assets/ff/voucher-lite-blue.webp?v=20261221blue2";
    if (
      text.includes("month") ||
      text.includes("monthly") ||
      text.includes("моҳ") ||
      text.includes("месяц") ||
      text.includes("месяч")
    ) {
      return ffAsset("voucher-monthly");
    }
    return ffAsset("voucher-weekly");
  }

  if (
    text.includes("levelpass") ||
    text.includes("level pass") ||
    text.includes("level up") ||
    text.includes("пропуск прокачки")
  ) {
    // Номҳои API ҳам англисӣ (`Level Up Pass 10`), ҳам русӣ (`Пропуск прокачки 10 LVL`) мешаванд.
    const level = text.match(/(?:6|10|15|20|25|30)/)?.[0];
    return ffAsset(`pass-${level ?? "6"}-lvl`);
  }

  // Evo Access ва Booyah иконкаҳои мавҷудаи маҳаллии лоиҳаанд.
  if (text.includes("evo")) {
    if (text.includes("30")) return "/images/ff/evo-30d.webp";
    if (text.includes("7")) return "/images/ff/evo-7d.webp";
    return "/images/ff/evo-3d.webp";
  }
  if (text.includes("booyah")) {
    return text.includes("premium") ? "/images/ff/booyah-premium.webp" : "/images/ff/booyah.webp";
  }

  if (
    text.includes("diamond") ||
    text.includes("алмаз") ||
    text.includes("алмос") ||
    text.includes("diamonds") ||
    text.includes("dia")
  ) {
    const amount = numberFromProduct(product);
    if (amount === null) return null;
    const asset = FF_DIAMOND_TIERS[amount];
    // Номинали минтақавии нодирро ба иконкаи рақами дигар маҷбуран намепайвандем.
    // Дар ин ҳолат productArt ба mapping-и дақиқи маҳсулот бармегардад.
    return asset ? ffAsset(asset) : null;
  }

  return null;
}

function freeFireB2BArt(product: ProductArtInput): string | null {
  const byId = FF_B2B_ART_BY_ID[Number(product.id)];
  if (byId) return byId;

  const text = normalized(`${product.name} ${product.sku ?? ""}`);
  if (text.includes("ваучер") || text.includes("voucher")) {
    if (text.includes("месяц") || text.includes("month")) {
      return "/images/ff/voucher-month.webp";
    }
    return "/images/ff/voucher-week.webp";
  }

  const amount = numberFromProduct(product);
  const tier = amount && [100, 310, 520, 1060, 2180, 5600].includes(amount)
    ? amount
    : null;
  return tier ? `/images/ff/dia-${tier}.webp` : null;
}

function bloodStrikeArt(product: ProductArtInput): string | null {
  const text = normalized(`${product.name} ${product.sku ?? ""}`);
  const amount = numberFromProduct(product);

  if (text.includes("strike pass elite") || text.includes("pass elite")) return bsAsset("pass-elite");
  if (text.includes("strike pass premium") || text.includes("pass premium")) return bsAsset("pass-premium");
  if (text.includes("level up pass") || text.includes("levelup")) return bsAsset("pass-levelup");
  if (text.includes("season pass") || text.includes("pass season")) return bsAsset("pass-season");

  if (text.includes("ultra") && text.includes("chest")) return bsAsset("chest-ultra");
  if (text.includes("flutter") && (text.includes("safe") || text.includes("chest"))) return bsAsset("flutter-safe");
  if (text.includes("tokyo ghoul") && (text.includes("upgrade") || text.includes("chest"))) return bsAsset("tg-upgrade-chest");
  if (text.includes("tokyo ghoul") && (text.includes("voucher") || text.includes("stash"))) {
    return text.includes("ii") || text.includes("valor ii") ? bsAsset("tg-voucher-ii") : bsAsset("tg-voucher-i");
  }
  if (text.includes("snake") && text.includes("voucher")) return bsAsset("snake-voucher");
  if (text.includes("snake") && (text.includes("chest") || text.includes("upgrade"))) return bsAsset("snake-chest");
  if (text.includes("lucky bag") || text.includes("weekly bag")) return bsAsset("lucky-bag-week");

  // Деалҳои Blood Strike (049deal…999deal) — бастаҳои тилоӣ бо маблағи
  // `amount` (49…999). Дар номи онҳо калимаи «gold» нест → бояд
  // иловагӣ истифода шавад, вагарна иконка намегирад (соҳиб 22.12.2026).
  if (
    text.includes("gold") ||
    text.includes("кристалл") ||
    text.includes("crystal") ||
    text.includes("золото") ||
    text.includes("deal")
  ) {
    if (amount === null || amount <= 352) return bsAsset("gold-51");
    if (amount <= 872) return bsAsset("gold-500");
    if (amount <= 1700) return bsAsset("gold-1000");
    if (amount <= 2500) return bsAsset("gold-2000");
    if (amount <= 7000) return bsAsset("gold-5000");
    return bsAsset("gold-5000");
  }
  return null;
}

function monthKey(text: string): "1m" | "3m" | "6m" | "12m" {
  if (text.includes("12m") || text.includes("12 month") || text.includes("12 мес")) return "12m";
  if (text.includes("6m") || text.includes("6 month") || text.includes("6 мес")) return "6m";
  if (text.includes("3m") || text.includes("3 month") || text.includes("3 мес")) return "3m";
  return "1m";
}

function pubgArt(product: ProductArtInput): string | null {
  const text = normalized(`${product.name} ${product.sku ?? ""}`);
  const amount = numberFromProduct(product);

  if (text.includes("wow")) {
    const wow = [60, 325, 660, 1800, 3850, 8100].find((value) => value === amount);
    return pubgAsset(`wow-${wow ?? 60}`);
  }
  if (text.includes("uc") || text.includes("unknown currency") || text.includes("юнит")) {
    const tiers = [60, 325, 660, 1800, 3850, 8100, 16200, 24300, 32400];
    const tier = tiers.reduce((best, value) =>
      amount !== null && Math.abs(value - amount) < Math.abs(best - amount) ? value : best,
    tiers[0]);
    return pubgAsset(`uc-${tier}`);
  }

  const months = monthKey(text);
  if (text.includes("prime plus") || text.includes("primeplus")) return pubgAsset(`prime-plus-${months}`);
  if (text.includes("prime")) return pubgAsset(`prime-${months}`);
  if (text.includes("elite pass plus") || text.includes("elite plus")) return pubgAsset("elite-plus");
  if (text.includes("elite pass") || text.includes("elite")) return pubgAsset(text.includes("100") ? "elite-100" : "elite-50");
  if (text.includes("first purchase") || text.includes("first_purchase")) return pubgAsset("first-purchase");
  if (text.includes("weekly deal 2") || text.includes("weekly_deal_2")) return pubgAsset("weekly-deal-2");
  if (text.includes("weekly deal") || text.includes("weekly_deal")) return pubgAsset("weekly-deal-1");
  if (text.includes("weekly mythic")) return pubgAsset("weekly-mythic");
  if (text.includes("mythic emblem")) return pubgAsset("mythic-emblem");
  if (text.includes("firearm") || text.includes("upgradeable firearm")) return pubgAsset("firearm-materials");
  return null;
}

function robloxArt(product: ProductArtInput): string | null {
  const byId = ROBLOX_ART_BY_ID[product.id];
  if (byId) return robloxAsset(byId);
  const amount = numberFromProduct(product);
  if (amount && [10, 20, 30, 40, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 2000, 5000].includes(amount)) {
    return robloxAsset(amount);
  }
  return null;
}

/**
 * Интихоби иконка танҳо намуди зоҳириро тағйир медиҳад; ID, нарх ва мантиқи API бетағйир мемонад.
 * Барои Free Fire аввал ассетҳои равшани маҳаллӣ истифода мешаванд, барои дигар бозиҳо харитаи умумӣ.
 */
export function productArt(game: Pick<Game, "slug">, product: ProductArtInput): string | null {
  const key = `${game.slug}/${product.id}`;
  if (game.slug === "arena-breakout") {
    return arenaBreakoutArt(product);
  }
  if (game.slug === "free-fire-b2b") {
    return freeFireB2BArt(product) ?? genericImages[key] ?? null;
  }
  if (game.slug === "free-fire") {
    return freeFireArt(product) ?? genericImages[key] ?? null;
  }
  if (game.slug === "blood-strike") {
    return bloodStrikeArt(product) ?? genericImages[key] ?? null;
  }
  if (game.slug === "pubg-mobile") {
    return pubgArt(product) ?? genericImages[key] ?? null;
  }
  if (game.slug === "roblox" || game.slug === "rubolx") {
    return robloxArt(product) ?? genericImages[key] ?? null;
  }
  return genericImages[key] ?? null;
}
