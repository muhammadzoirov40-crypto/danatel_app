"""Create original local Roblox fallback icons at 256px and 512px.

The artwork is project-created fallback art.  It does not copy a Roblox logo or
image from an external site.  Both sizes are rendered from the same vector-like
primitives so the 512px file is not an upscale of the small file.
"""

from __future__ import annotations

import struct
import zlib
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
FALLBACK = ROOT / "icons-fallback" / "roblox"
PUBLIC = ROOT / "frontend" / "public" / "assets" / "roblox"


def png_rgba(path: Path, size: int, pixels: bytes) -> None:
    def chunk(kind: bytes, payload: bytes) -> bytes:
        return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", zlib.crc32(kind + payload) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + pixels[y * size * 4 : (y + 1) * size * 4] for y in range(size))
    out = b"\x89PNG\r\n\x1a\n"
    out += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    out += chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(out)


def make_icon(size: int) -> bytes:
    pixels = bytearray(size * size * 4)

    def put(x: int, y: int, color: tuple[int, int, int, int]) -> None:
        if 0 <= x < size and 0 <= y < size:
            i = (y * size + x) * 4
            pixels[i : i + 4] = bytes(color)

    def rect(left: int, top: int, right: int, bottom: int, color: tuple[int, int, int, int]) -> None:
        for y in range(top, bottom + 1):
            for x in range(left, right + 1):
                put(x, y, color)

    def diamond(cx: int, cy: int, radius: int, color: tuple[int, int, int, int]) -> None:
        for y in range(cy - radius, cy + radius + 1):
            width = radius - abs(y - cy)
            for x in range(cx - width, cx + width + 1):
                put(x, y, color)

    k = size / 256
    rect(round(34 * k), round(34 * k), round(222 * k), round(222 * k), (16, 185, 129, 255))
    rect(round(48 * k), round(48 * k), round(208 * k), round(208 * k), (5, 150, 105, 255))
    diamond(round(128 * k), round(128 * k), round(54 * k), (255, 255, 255, 255))
    diamond(round(128 * k), round(128 * k), round(31 * k), (16, 185, 129, 255))
    return bytes(pixels)


def main() -> None:
    for size, name in ((256, "roblox-game-256.png"), (512, "roblox-game-512.png")):
        pixels = make_icon(size)
        png_rgba(FALLBACK / name, size, pixels)
        png_rgba(PUBLIC / name, size, pixels)
    # Compatibility path used by older cached bundles.
    (FALLBACK / "roblox-game.png").write_bytes((FALLBACK / "roblox-game-256.png").read_bytes())
    (PUBLIC / "roblox-game.png").write_bytes((PUBLIC / "roblox-game-256.png").read_bytes())


if __name__ == "__main__":
    main()
