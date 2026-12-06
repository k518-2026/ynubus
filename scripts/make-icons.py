# Draws the app icons (192, 512, apple-touch 180) with Pillow.
# Usage: python scripts/make-icons.py   (run from the repo root)
# Content stays inside the central circle so the 512px file also works as a maskable icon.
from PIL import Image, ImageDraw, ImageFont

BG = (31, 95, 168)        # #1f5fa8
WHITE = (255, 255, 255)
STRIPE = (160, 196, 236)
LIGHT = (255, 210, 74)
DARK = (18, 58, 105)
FONT = "C:/Windows/Fonts/YuGothB.ttc"

K = 2048                  # supersampled canvas
SCALE = 0.86              # shrink the artwork toward the centre


def s(v):
    """512-unit design coordinate -> supersampled pixel."""
    return (256 + (v - 256) * SCALE) * (K / 512)


def draw():
    img = Image.new("RGB", (K, K), BG)
    d = ImageDraw.Draw(img)
    # body
    d.rounded_rectangle([s(126), s(96), s(386), s(290)], radius=36 * SCALE * K / 512, fill=WHITE)
    # windows
    for x0 in (148, 224, 300):
        d.rounded_rectangle([s(x0), s(128), s(x0 + 64), s(190)], radius=8 * SCALE * K / 512, fill=BG)
    # stripe
    d.rectangle([s(126), s(214), s(386), s(226)], fill=STRIPE)
    # headlights
    for cx in (160, 352):
        r = 11 * SCALE * K / 512
        d.ellipse([s(cx) - r, s(258) - r, s(cx) + r, s(258) + r], fill=LIGHT)
    # wheels
    for cx in (182, 330):
        r = 31 * SCALE * K / 512
        d.ellipse([s(cx) - r, s(296) - r, s(cx) + r, s(296) + r], fill=DARK, outline=WHITE, width=int(7 * SCALE * K / 512))
    # label
    font = ImageFont.truetype(FONT, int(96 * SCALE * K / 512), index=0)
    text = "新道"
    bbox = d.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.text((K / 2 - tw / 2 - bbox[0], s(392) - th / 2 - bbox[1]), text, font=font, fill=WHITE)
    return img


big = draw()
for name, size in (("icon-512.png", 512), ("icon-192.png", 192), ("apple-touch-icon.png", 180)):
    big.resize((size, size), Image.LANCZOS).save(name, optimize=True)
    print("wrote", name, size)
