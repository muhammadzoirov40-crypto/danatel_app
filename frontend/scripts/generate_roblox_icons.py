"""Generate original, local Roblox/Robux fallback icons.

No third-party artwork is used here.  The icons are deliberately simple
project artwork: a Robux-style diamond, a coin stack, and a readable amount.
The output is deterministic RGBA PNG (256x256) and is copied to the frontend
public assets directory by this script.

Единая сетка композиции (координаты — в единицах итогового 256×256):

  * линия основания стопки, боковые поля и полоса подписи — фиксированы,
    поэтому все 17 иконок имеют одинаковые поля по краям и одинаковую
    высоту подписи → в сетке карточек они выровнены;
  * стопка растёт ВВЕРХ от линии основания (выше номинал → выше стопка);
  * подпись номинала стоит ПОД стопкой с зазором — раньше она рисовалась
    внутри стопки (`top_y + 31`) и налезала на монеты у крупных номиналов,
    из-за чего подписи убрали. Теперь коллизия невозможна.

Подпись рисуется системным жирным TTF через Pillow (Arial/Segoe/DejaVu);
если Pillow или шрифт недоступны — встроенный пиксельный шрифт проекта.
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

# --- Единая сетка композиции (единицы = итоговый холст 256×256) ---
GROUND_Y = 150        # линия основания стопки — одинакова для всех иконок
COIN_H = 9            # высота одной монеты (output units)
BAND_TOP = 176        # верх полосы подписи номинала
BAND_H = 48           # высота полосы подписи (нижнее поле = 256 - 224 = 32)
BAND_MAX_W = 140      # максимальная ширина подписи (стопка занимает 148)
INK = (37, 99, 235, 255)  # = синий монеты: читается и на светлом, и на тёмном фоне

# Жирные TTF по умолчанию (Windows / Linux / macOS) — порядок не важен.
FONT_CANDIDATES = (
    r"C:\Windows\Fonts\arialbd.ttf",
    r"C:\Windows\Fonts\segoeuib.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
)


def font_path() -> str | None:
    """Первый существующий жирный TTF для подписи номинала (или None)."""
    for raw in FONT_CANDIDATES:
        p = Path(raw)
        if p.exists():
            return str(p)
    return None


def stamp_amount(pixels: bytes, amount: int, ttf: str) -> bytes | None:
    """Подпись номинала в фиксированной полосе (Pillow, сглаживание AA).

    Возвращает None, если Pillow/шрифт недоступен → вызывающий код
    использует встроенный пиксельный шрифт проекта.
    """
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        return None

    text = str(amount)
    img = Image.frombytes("RGBA", (SIZE, SIZE), pixels)
    draw = ImageDraw.Draw(img)
    # Подбор кегля: цифры должны уместиться в полосе по высоте и ширине.
    size = int(BAND_H / 0.72)  # cap-height ≈ 0.72 em
    font = None
    bbox = None
    while size >= 12:
        try:
            font = ImageFont.truetype(ttf, size)
            bbox = draw.textbbox((0, 0), text, font=font)
        except OSError:
            return None
        if (bbox[2] - bbox[0]) <= BAND_MAX_W and (bbox[3] - bbox[1]) <= BAND_H:
            break
        size -= 2
    else:
        return None
    if font is None or bbox is None:
        return None
    # Центрируем глифы и по горизонтали, и по вертикали внутри полосы.
    w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
    x = (SIZE - w) / 2 - bbox[0]
    y = BAND_TOP + (BAND_H - h) / 2 - bbox[1]
    draw.text((x, y), text, font=font, fill=INK)
    return img.tobytes()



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
    ground = GROUND_Y * SCALE          # фиксированная линия основания
    coin_h = COIN_H * SCALE
    left, right = 54 * SCALE, 202 * SCALE
    # Soft shadow keeps the transparent icon grounded without a background.
    c.ellipse(128 * SCALE, ground + 7 * SCALE, 72 * SCALE, 10 * SCALE, (15, 43, 92, 30))
    # Стопка растёт вверх от линии основания: level 0 — нижняя монета.
    for level in range(stack):
        y = ground - (level + 1) * coin_h
        c.rect(left, int(y), right, int(y + coin_h), (37, 99, 235, 255))
        c.ellipse(128 * SCALE, y, 74 * SCALE, 18 * SCALE, (96, 165, 250, 255))
        c.ellipse(128 * SCALE, y - 2 * SCALE, 66 * SCALE, 14 * SCALE, (219, 234, 254, 255))
        c.ellipse(128 * SCALE, y - 2 * SCALE, 66 * SCALE, 14 * SCALE, (37, 99, 235, 255))
    # Highlight and Robux-style diamond on the top coin.
    top_y = ground - stack * coin_h
    c.ellipse(128 * SCALE, top_y - 2 * SCALE, 66 * SCALE, 14 * SCALE, (219, 234, 254, 255))
    c.diamond(128 * SCALE, int(top_y - 2 * SCALE), 14 * SCALE, (37, 99, 235, 255))

    pixels = downsample(c)
    ttf = font_path()
    if ttf:
        stamped = stamp_amount(pixels, amount, ttf)
        if stamped is not None:
            return stamped
    # Фолбэк (нет Pillow/шрифта): пиксельный шрифт проекта — до даунсэмпла.
    c.number(
        amount,
        128 * SCALE,
        (BAND_TOP * SCALE) + (BAND_H * SCALE) // 2,
        max(1, (BAND_H * SCALE) // 7),
        INK,
    )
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
