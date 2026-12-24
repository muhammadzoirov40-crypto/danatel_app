"""Prepare small transparent Arena Breakout product PNGs from project assets."""

from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "frontend/public/images/ab"
OUTPUT = ROOT / "frontend/public/assets/arena-breakout"
ASSETS = {
    "beginner.webp": "beginner-select.png",
    "advanced-bp.webp": "advanced-battle-pass.png",
    "premium-bp.webp": "premium-battle-pass.png",
    "bonds-60.webp": "bonds-60.png",
    "bonds-310.webp": "bonds-310.png",
    "bonds-630.webp": "bonds-630.png",
    "bonds-1580.webp": "bonds-1580.png",
    "bonds-3200.webp": "bonds-3200.png",
    "bonds-6500.webp": "bonds-6500.png",
}


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for source_name, output_name in ASSETS.items():
        image = Image.open(SOURCE / source_name).convert("RGBA")
        image = image.crop((0, 0, image.width, 414))
        image.thumbnail((256, 256), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        canvas.alpha_composite(
            image,
            ((256 - image.width) // 2, (256 - image.height) // 2),
        )

        # Дар ассети watermark танҳо пикселҳои хеле шаффофи пасзаминаанд.
        pixels = canvas.load()
        for y in range(canvas.height):
            for x in range(canvas.width):
                red, green, blue, alpha = pixels[x, y]
                if alpha <= 50:
                    pixels[x, y] = (0, 0, 0, 0)

        canvas.quantize(
            colors=128,
            method=Image.Quantize.FASTOCTREE,
            dither=Image.Dither.NONE,
        ).save(OUTPUT / output_name, "PNG", optimize=True)


if __name__ == "__main__":
    main()
