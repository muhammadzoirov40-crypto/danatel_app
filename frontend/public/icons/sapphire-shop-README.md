# Sapphire shop icon

Transparent 1:1 game-shop icon — a deep-sapphire bag overflowing with glowing
blue faceted diamonds. Original vector artwork, no external assets.

## Files

| File | Use |
| --- | --- |
| `sapphire-shop.svg` | Source vector — edit this, then re-export |
| `sapphire-shop-4096.png` | 4K master, transparent |
| `sapphire-shop-1024.png` | Large preview / store artwork |
| `sapphire-shop-512.png` | PWA / app tile |
| `sapphire-shop-192.png` | Small tile / favicon-size |
| `sapphire-shop-1024.webp` | Optimised web version |
| `sapphire-shop-512.webp` | Optimised app version |
| `sapphire-shop-192.webp` | Optimised small version |

All raster exports keep an alpha channel (transparent corners). The artwork is
centred with safe padding, so it can be cropped to a rounded square without
clipping the bag or diamonds.

## Usage

```tsx
<img
  src="/icons/sapphire-shop-512.webp"
  width={96}
  height={96}
  alt="Sapphire shop"
  loading="lazy"
  decoding="async"
/>
```

For a full-bleed tile, use the PNG/WebP as a background and keep the icon
centred; do not add an opaque background inside the asset.
