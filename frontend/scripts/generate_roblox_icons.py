"""Generate original, local Roblox/Robux fallback icons.

No third-party artwork is used here.  The icons are deliberately simple
project artwork: a Robux-style diamond, a coin stack, and a readable amount.
The output is deterministic RGBA PNG (256x256) and is copied to the frontend
public assets directory by this script.
"""

from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
FALLBACK = ROOT / "icons-fallback" / "roblox"
PUBLIC = ROOT / "frontend" / "public" / "assets" / "roblox"
SCALE = 3
SIZE = 256
W = H = SIZE * SCALE

AMOUNTS = (10, 20, 30, 40, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 2000, 5000)
STACKS = {
    10: 2, 20: 2, 30: 3, 40: 3, 50: 4,
    100: 4, 200: 5, 300: 5, 400: 6, 500: 6,
    600: 7, 700: 7, 800: 8, 900: 8, 1000: 9, 2000: 10, 5000: 12,
}
DIGITS = {
    "0": ("111", "101", "101", "101", "101", "101", "111"),
    "1": ("010", "110", "010", "010", "010", "010", "111"),
    "2": ("111", "001", "001", "111", "100", "100", "111"),
    "3": ("111", "001", "001", "111", "001", "001", "111"),
    "4": ("101", "101", "101", "111", "001", "001", "001"),
    "5": ("111", "100", "100", "111", "001", "001", "111"),
    "6": ("111", "100", "100", "111", "101", "101", "111"),
    "7": ("111", "001", "001", "010", "010", "010", "010"),
    "8": ("111", "101", "101", "111", "101", "101", "111"),
    "9": ("111", "101", "101", "111", "001", "001", "111"),
}


def blend(dst: tuple[int, int, int, int], src: tuple[int, int, int, int]) -> tuple[int, int, int, int]:
    sa = src[3] / 255
    da = dst[3] / 255
    oa = sa + da * (1 - sa)
    if oa <= 0:
        return (0, 0, 0, 0)
    return tuple(
        round((src[i] * sa + dst[i] * da * (1 - sa)) / oa) for i in range(3)
    ) + (round(oa * 255),)


class Canvas:
    def __init__(self) -> None:
        self.pixels = bytearray(W * H * 4)

    def pixel(self, x: int, y: int, color: tuple[int, int, int, int]) -> None:
        if 0 <= x < W and 0 <= y < H:
            i = (y * W + x) * 4
            if color[3] == 255:
                self.pixels[i : i + 4] = bytes(color)
                return
            old = tuple(self.pixels[i : i + 4])
            self.pixels[i : i + 4] = bytes(blend(old, color))

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, color: tuple[int, int, int, int]) -> None:
        left, right = int(cx - rx), int(cx + rx)
        top, bottom = int(cy - ry), int(cy + ry)
        for y in range(top, bottom + 1):
            yy = (y - cy) / ry
            for x in range(left, right + 1):
                xx = (x - cx) / rx
                if xx * xx + yy * yy <= 1:
                    self.pixel(x, y, color)

    def rect(self, left: int, top: int, right: int, bottom: int, color: tuple[int, int, int, int]) -> None:
        for y in range(top, bottom + 1):
            for x in range(left, right + 1):
                self.pixel(x, y, color)

    def diamond(self, cx: int, cy: int, radius: int, color: tuple[int, int, int, int]) -> None:
        for y in range(cy - radius, cy + radius + 1):
            width = radius - abs(y - cy)
            for x in range(cx - width, cx + width + 1):
                self.pixel(x, y, color)

    def digit(self, value: str, x: int, y: int, scale: int, color: tuple[int, int, int, int]) -> None:
        for row, bits in enumerate(DIGITS[value]):
            for col, bit in enumerate(bits):
                if bit == "1":
                    self.rect(x + col * scale, y + row * scale, x + (col + 1) * scale - 1, y + (row + 1) * scale - 1, color)

    def number(self, value: int, cx: int, cy: int, scale: int, color: tuple[int, int, int, int]) -> None:
        text = str(value)
        width = len(text) * 3 * scale + (len(text) - 1) * scale
        x = cx - width // 2
        y = cy - (7 * scale) // 2
        for char in text:
            self.digit(char, x, y, scale, color)
            x += 4 * scale


def downsample(canvas: Canvas) -> bytes:
    out = bytearray(SIZE * SIZE * 4)
    for y in range(SIZE):
        for x in range(SIZE):
            totals = [0, 0, 0, 0]
            for yy in range(SCALE):
                for xx in range(SCALE):
                    i = ((y * SCALE + yy) * W + x * SCALE + xx) * 4
                    for c in range(4):
                        totals[c] += canvas.pixels[i + c]
            j = (y * SIZE + x) * 4
            out[j : j + 4] = bytes(v // (SCALE * SCALE) for v in totals)
    return bytes(out)


def png_rgba(path: Path, pixels: bytes) -> None:
    def chunk(kind: bytes, payload: bytes) -> bytes:
        return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", zlib.crc32(kind + payload) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + pixels[y * SIZE * 4 : (y + 1) * SIZE * 4] for y in range(SIZE))
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", SIZE, SIZE, 8, 6, 0, 0, 0))
    data += chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def make_icon(amount: int) -> bytes:
    c = Canvas()
    stack = STACKS[amount]
    top_y = 83 * SCALE
    coin_h = 11 * SCALE
    left, right = 54 * SCALE, 202 * SCALE
    # Soft shadow keeps the transparent icon grounded without a background.
    c.ellipse(128 * SCALE, (top_y + stack * coin_h + 7 * SCALE), 72 * SCALE, 10 * SCALE, (15, 43, 92, 30))
    for level in range(stack):
        y = top_y + (stack - level - 1) * coin_h
        c.rect(left, int(y), right, int(y + coin_h), (37, 99, 235, 255))
        c.ellipse(128 * SCALE, y, 74 * SCALE, 18 * SCALE, (96, 165, 250, 255))
        c.ellipse(128 * SCALE, y - 2 * SCALE, 66 * SCALE, 14 * SCALE, (219, 234, 254, 255))
        c.ellipse(128 * SCALE, y - 2 * SCALE, 66 * SCALE, 14 * SCALE, (37, 99, 235, 255))
    # Highlight and Robux-style diamond on the top coin.
    c.ellipse(128 * SCALE, top_y - 2 * SCALE, 66 * SCALE, 14 * SCALE, (219, 234, 254, 255))
    c.diamond(128 * SCALE, int(top_y - 2 * SCALE), 14 * SCALE, (37, 99, 235, 255))
    text_scale = 5 * SCALE if amount < 1000 else 4 * SCALE
    c.number(amount, 128 * SCALE, int(top_y + 31 * SCALE), text_scale, (21, 59, 120, 255))
    return downsample(c)


def make_game_icon() -> bytes:
    c = Canvas()
    # Оригинальная fallback-иконка проекта: без копирования брендинги аз берун.
    c.rect(34 * SCALE, 34 * SCALE, 222 * SCALE, 222 * SCALE, (16, 185, 129, 255))
    c.rect(48 * SCALE, 48 * SCALE, 208 * SCALE, 208 * SCALE, (5, 150, 105, 255))
    c.diamond(128 * SCALE, 128 * SCALE, 54 * SCALE, (255, 255, 255, 255))
    c.diamond(128 * SCALE, 128 * SCALE, 31 * SCALE, (16, 185, 129, 255))
    return downsample(c)


def main() -> None:
    for amount in AMOUNTS:
        filename = f"roblox-robux-{amount}.png"
        pixels = make_icon(amount)
        png_rgba(FALLBACK / filename, pixels)
        png_rgba(PUBLIC / filename, pixels)
    game_pixels = make_game_icon()
    png_rgba(FALLBACK / "roblox-game.png", game_pixels)
    png_rgba(PUBLIC / "roblox-game.png", game_pixels)
    print(f"generated {len(AMOUNTS)} Roblox icons in {PUBLIC}")


if __name__ == "__main__":
    main()
