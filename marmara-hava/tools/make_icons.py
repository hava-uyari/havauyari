"""Marmara Hava â€” PWA ikonlarÄ±nÄ± Ã¼retir (Pillow)."""
from PIL import Image, ImageDraw, ImageFilter
import os

OUT = os.path.join(os.path.dirname(os.path.dirname(__file__)), "icons")
os.makedirs(OUT, exist_ok=True)
S = 1024
SS = 4
W = S * SS


def rounded_rect(draw, box, radius, fill):
    draw.rounded_rectangle(box, radius=radius, fill=fill)


def make_icon(size, maskable=False):
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # arka plan gradyanÄ± (dikey)
    bg = Image.new("RGB", (1, W))
    top = (13, 42, 74)
    bot = (5, 12, 24)
    for y in range(W):
        t = y / W
        bg.putpixel((0, y), tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)))
    bg = bg.resize((W, W))
    bg = bg.convert("RGBA")

    mask = Image.new("L", (W, W), 0)
    md = ImageDraw.Draw(mask)
    pad = 0 if maskable else int(W * 0.045)
    md.rounded_rectangle([pad, pad, W - pad, W - pad], radius=int(W * 0.235), fill=255)
    img.paste(bg, (0, 0), mask)
    d = ImageDraw.Draw(img)

    # Ã¼st Ä±ÅŸÄ±ma
    glow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([W * 0.05, -W * 0.32, W * 0.95, W * 0.55], fill=(76, 196, 255, 60))
    glow = glow.filter(ImageFilter.GaussianBlur(W * 0.10))
    img.alpha_composite(glow)

    # gÃ¼neÅŸ
    cx, cy, r = W * 0.37, W * 0.36, W * 0.145
    sun = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sun)
    sd.ellipse([cx - r * 2.1, cy - r * 2.1, cx + r * 2.1, cy + r * 2.1], fill=(255, 196, 107, 26))
    sd.ellipse([cx - r * 1.35, cy - r * 1.35, cx + r * 1.35, cy + r * 1.35], fill=(255, 196, 107, 40))
    sun = sun.filter(ImageFilter.GaussianBlur(W * 0.012))
    img.alpha_composite(sun)
    d = ImageDraw.Draw(img)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 209, 102, 255))

    # bulut (Ã¼Ã§ daire + gÃ¶vde)
    cloud = (238, 246, 255, 255)
    bx, by = W * 0.50, W * 0.585
    d.ellipse([bx - W * 0.19, by - W * 0.115, bx + W * 0.03, by + W * 0.105], fill=cloud)
    d.ellipse([bx - W * 0.05, by - W * 0.185, bx + W * 0.24, by + W * 0.105], fill=cloud)
    d.ellipse([bx + W * 0.10, by - W * 0.075, bx + W * 0.30, by + W * 0.105], fill=cloud)
    d.rounded_rectangle(
        [bx - W * 0.19, by - W * 0.012, bx + W * 0.30, by + W * 0.105],
        radius=W * 0.06, fill=cloud
    )

    # yaÄŸmur damlalarÄ±
    for i, dx in enumerate([-0.10, 0.0, 0.10]):
        x = bx + W * dx
        y0 = by + W * 0.155
        y1 = by + W * 0.245 + (W * 0.012 if i == 1 else 0)
        d.line([(x, y0), (x - W * 0.012, y1)], fill=(120, 198, 255, 235), width=int(W * 0.021))

    # ÅŸimÅŸek
    bolt = [
        (W * 0.545, W * 0.60), (W * 0.455, W * 0.755), (W * 0.535, W * 0.755),
        (W * 0.485, W * 0.885), (W * 0.625, W * 0.715), (W * 0.545, W * 0.715),
        (W * 0.60, W * 0.60)
    ]
    d.polygon(bolt, fill=(255, 214, 112, 255))

    # hafif iÃ§ kenar
    d.rounded_rectangle(
        [pad, pad, W - pad, W - pad], radius=int(W * 0.235),
        outline=(150, 205, 255, 70), width=int(W * 0.006)
    )

    out = img.resize((size, size), Image.LANCZOS)
    return out


def badge(size=96):
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse([W * 0.06, W * 0.06, W * 0.94, W * 0.94], fill=(10, 22, 38, 255))
    # basit bulut + damla
    cloud = (232, 244, 255, 255)
    d.ellipse([W * 0.20, W * 0.34, W * 0.46, W * 0.60], fill=cloud)
    d.ellipse([W * 0.32, W * 0.24, W * 0.66, W * 0.60], fill=cloud)
    d.ellipse([W * 0.50, W * 0.36, W * 0.78, W * 0.60], fill=cloud)
    d.rounded_rectangle([W * 0.20, W * 0.46, W * 0.78, W * 0.60], radius=W * 0.07, fill=cloud)
    d.line([(W * 0.38, W * 0.66), (W * 0.33, W * 0.82)], fill=(120, 198, 255, 255), width=int(W * 0.05))
    d.line([(W * 0.60, W * 0.66), (W * 0.55, W * 0.82)], fill=(120, 198, 255, 255), width=int(W * 0.05))
    return img.resize((size, size), Image.LANCZOS)


make_icon(192).save(os.path.join(OUT, "icon-192.png"))
make_icon(512).save(os.path.join(OUT, "icon-512.png"))
make_icon(512, maskable=True).save(os.path.join(OUT, "icon-512-maskable.png"))
make_icon(180).save(os.path.join(OUT, "apple-touch-icon.png"))
badge(96).save(os.path.join(OUT, "badge-96.png"))

# SVG sÃ¼rÃ¼mÃ¼ (favicon)
svg = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs>
<linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#0d2a4a"/><stop offset="1" stop-color="#050c18"/>
</linearGradient>
<linearGradient id="s" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#ffb347"/>
</linearGradient>
</defs>
<rect width="512" height="512" rx="120" fill="url(#g)"/>
<circle cx="190" cy="184" r="74" fill="url(#s)"/>
<g fill="#eef6ff">
<circle cx="256" cy="300" r="98"/>
<circle cx="360" cy="330" r="74"/>
<circle cx="170" cy="336" r="66"/>
<rect x="160" y="320" width="220" height="76" rx="38"/>
</g>
<path d="M296 300l-46 82h42l-26 66 74-92h-42l24-56z" fill="#ffd670"/>
<g stroke="#78c6ff" stroke-width="12" stroke-linecap="round">
<line x1="206" y1="412" x2="198" y2="446"/><line x1="262" y1="412" x2="254" y2="446"/>
</g>
</svg>'''
open(os.path.join(OUT, "icon.svg"), "w", encoding="utf-8").write(svg)
print("ikonlar Ã¼retildi")

