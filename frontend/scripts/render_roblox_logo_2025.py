"""Rasterize the downloaded Wikimedia SVG into crisp local PNG sizes.

The SVG source is kept verbatim in icons-source/roblox.  This small renderer
uses the same documented geometry and colours from that source; it does not
upscale the 400px PNG preview and produces independent 256px/512px rasters.
"""

from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "frontend" / "public" / "assets" / "roblox"
SOURCE = ROOT / "icons-source" / "roblox" / "roblox-logo-2025.svg"
BLUE = (49, 86, 255, 255)  # #3156ff from the downloaded SVG source
WHITE = (255, 255, 255, 255)


def png_rgba(path: Path, size: int, pixels: bytes) -> None:
    def chunk(kind: bytes, payload: bytes) -> bytes:
        return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", zlib.crc32(kind + payload) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + pixels[y * size * 4 : (y + 1) * size * 4] for y in range(size))
    data = b"\x89PNG\r\n\x1a\n"
    data += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    data += chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    path.write_bytes(data)


def make_logo(size: int) -> bytes:
    # Render at 4x and box-filter down for clean rounded/diagonal edges.
    scale = 4
    n = size * scale
    pixels = bytearray(n * n * 4)

    def put(x: int, y: int, color: tuple[int, int, int, int]) -> None:
        if 0 <= x < n and 0 <= y < n:
            i = (y * n + x) * 4
            pixels[i : i + 4] = bytes(color)

    def polygon(points: list[tuple[float, float]], color: tuple[int, int, int, int]) -> None:
        points = [(x * scale, y * scale) for x, y in points]
        min_y = max(0, math.floor(min(y for _, y in points)))
        max_y = min(n - 1, math.ceil(max(y for _, y in points)))
        for y in range(min_y, max_y + 1):
            scan_y = y + 0.5
            intersections: list[float] = []
            for (x1, y1), (x2, y2) in zip(points, points[1:] + points[:1]):
                if (y1 <= scan_y < y2) or (y2 <= scan_y < y1):
                    intersections.append(x1 + (scan_y - y1) * (x2 - x1) / (y2 - y1))
            intersections.sort()
            for left, right in zip(intersections[::2], intersections[1::2]):
                for x in range(max(0, math.floor(left)), min(n, math.ceil(right))):
                    put(x, y, color)

    def rounded_rect(radius: float, color: tuple[int, int, int, int]) -> None:
        r = radius * scale
        for y in range(n):
            for x in range(n):
                dx = min(x, n - 1 - x)
                dy = min(y, n - 1 - y)
                if dx >= r or dy >= r or (dx - r) ** 2 + (dy - r) ** 2 <= r * r:
                    put(x, y, color)

    rounded_rect(54.8 * size / 320.4, BLUE)
    k = size / 320.4
    polygon([(99 * k, 56.5 * k), (266 * k, 99.5 * k), (223.2 * k, 266.6 * k), (56 * k, 223.7 * k)], WHITE)
    polygon([(180.2 * k, 193.5 * k), (193.5 * k, 144.6 * k), (144.6 * k, 131.4 * k), (131.4 * k, 180.2 * k)], BLUE)

    out = bytearray(size * size * 4)
    area = scale * scale
    for y in range(size):
        for x in range(size):
            sums = [0, 0, 0, 0]
            for yy in range(scale):
                for xx in range(scale):
                    i = ((y * scale + yy) * n + x * scale + xx) * 4
                    for c in range(4):
                        sums[c] += pixels[i + c]
            j = (y * size + x) * 4
            out[j : j + 4] = bytes(v // area for v in sums)
    return bytes(out)


def main() -> None:
    if not SOURCE.exists():
        raise SystemExit(f"missing source: {SOURCE}")
    for size in (256, 512):
        png_rgba(OUT / f"roblox-logo-2025-{size}.png", size, make_logo(size))


if __name__ == "__main__":
    main()
