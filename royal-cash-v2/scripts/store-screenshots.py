"""Frames raw iPhone screenshots for the App Store listing.

Each output is 1290x2796 (the 6.9" size App Store Connect asks for, also
used for every smaller iPhone): the app's dark background, a gold headline
and a grey subline on top, and the screenshot below in rounded corners
with a thin gold edge, the way the app itself frames cards.

Usage:
    python scripts/store-screenshots.py <input-dir> <output-dir>

Input files are matched by name prefix to SHOTS below. Hebrew is laid out
with python-bidi because Pillow here has no complex-text support.
"""

import sys
from pathlib import Path

from bidi.algorithm import get_display
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1290, 2796
BG_TOP = (24, 24, 27)
BG_BOTTOM = (10, 10, 12)
GOLD = (212, 175, 55)
GREY = (170, 170, 175)
FONT_BOLD = "C:/Windows/Fonts/arialbd.ttf"
FONT = "C:/Windows/Fonts/arial.ttf"

# prefix -> (headline, subline, masks)
# masks: boxes in the source image's own pixels to paint over with the
# colour sampled just left of them (personal details such as a phone).
SHOTS = {
    "7": ("כל הערב על שולחן אחד", "כניסות וקופה — מתעדכן אצל כולם בזמן אמת", []),
    "6": ("מי משלם למי, בשנייה", "מינימום העברות, ושיתוף בוואטסאפ", []),
    "5": ("גם הפיצה נכנסת לחשבון", "הוצאות משותפות מתקזזות אוטומטית", []),
    "2": ("רואים איך הולך לך", "גרף אישי, שיאים והיסטוריית משחקים", []),
    "3": ("כל הסטטיסטיקה שלך", "רווח והפסד, אחוז ניצחון ושיא אישי", [(0.66, 0.676, 0.93, 0.712)]),
    "4": ("מחשבון סיכויים מובנה", "Hold'em ואומהה, עד 4 יריבים", []),
}


def rtl(text: str) -> str:
    return get_display(text)


def gradient() -> Image.Image:
    img = Image.new("RGB", (W, H), BG_BOTTOM)
    draw = ImageDraw.Draw(img)
    for y in range(H):
        t = y / H
        c = tuple(round(BG_TOP[i] * (1 - t) + BG_BOTTOM[i] * t) for i in range(3))
        draw.line([(0, y), (W, y)], fill=c)
    # A soft gold glow behind the headline, as on the login screen.
    glow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(glow).ellipse([W * 0.15, -150, W * 0.85, 520], fill=70)
    glow = glow.filter(ImageFilter.GaussianBlur(160))
    img.paste(Image.new("RGB", (W, H), GOLD), mask=glow.point(lambda v: v // 3))
    return img


def centered(draw, y, text, font, fill):
    shown = rtl(text)
    w = draw.textlength(shown, font=font)
    draw.text(((W - w) / 2, y), shown, font=font, fill=fill)


def mask(shot: Image.Image, boxes) -> Image.Image:
    shot = shot.copy()
    draw = ImageDraw.Draw(shot)
    for x0, y0, x1, y1 in boxes:
        box = [round(x0 * shot.width), round(y0 * shot.height), round(x1 * shot.width), round(y1 * shot.height)]
        fill = shot.getpixel((max(box[0] - 8, 0), (box[1] + box[3]) // 2))
        draw.rectangle(box, fill=fill)
    return shot


def frame(src: Path, headline: str, sub: str, boxes) -> Image.Image:
    canvas = gradient()
    draw = ImageDraw.Draw(canvas)
    centered(draw, 190, headline, ImageFont.truetype(FONT_BOLD, 96), GOLD)
    centered(draw, 320, sub, ImageFont.truetype(FONT, 54), GREY)

    shot = mask(Image.open(src).convert("RGB"), boxes)
    target_w = 1060
    target_h = round(shot.height * target_w / shot.width)
    shot = shot.resize((target_w, target_h), Image.LANCZOS)

    top = 470
    # Let the phone run off the bottom edge rather than shrinking it: the
    # top of each screen is where the content is.
    radius = 64
    rounded = Image.new("L", shot.size, 0)
    ImageDraw.Draw(rounded).rounded_rectangle([0, 0, *shot.size], radius=radius, fill=255)
    x = (W - target_w) // 2

    shadow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(shadow).rounded_rectangle([x, top + 20, x + target_w, top + 20 + target_h], radius=radius, fill=170)
    canvas.paste((0, 0, 0), mask=shadow.filter(ImageFilter.GaussianBlur(40)))

    canvas.paste(shot, (x, top), rounded)
    ImageDraw.Draw(canvas).rounded_rectangle(
        [x - 3, top - 3, x + target_w + 3, top + target_h + 3], radius=radius + 3, outline=(*GOLD, 255), width=4
    )
    return canvas


def main() -> None:
    src_dir, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    files = sorted(p for p in src_dir.iterdir() if p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp", ".heic"})
    order = list(SHOTS)
    for f in files:
        key = f.stem.split("_")[0].split("-")[0]
        if key not in SHOTS:
            print(f"skip {f.name}: no caption for '{key}'")
            continue
        headline, sub, boxes = SHOTS[key]
        out = out_dir / f"{order.index(key) + 1:02d}_{key}.png"
        frame(f, headline, sub, boxes).save(out, optimize=True)
        print(f"{f.name} -> {out.name}")


if __name__ == "__main__":
    main()
