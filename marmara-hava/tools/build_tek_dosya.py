# -*- coding: utf-8 -*-
"""
Tüm siteyi tek bir index.html içinde toplar.

Kullanım:
    python tools/build_tek_dosya.py

Çıktı:
    tek-dosya/index.html   (harici dosya gerektirmez)
"""
import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "tek-dosya" / "index.html"

# Bağımlılık sırası (config → app)
MODULES = ["config", "provinces", "logic", "icons", "api", "effects", "notify", "map", "app"]

IMPORT_RE = re.compile(
    r"""import\s*\{([^}]*)\}\s*from\s*['"]\./([A-Za-z0-9_-]+)\.js['"];?""", re.S
)
EXPORT_RE = re.compile(
    r"^export\s+(?:async\s+)?(?:const|let|var|function|class)\s+([A-Za-z0-9_$]+)", re.M
)


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def exports_of(src: str) -> list[str]:
    return EXPORT_RE.findall(src)


def bundle() -> str:
    chunks = ["/* ---- Marmara Hava · tek dosya paketi ---- */", "const __mods = {};"]
    for name in MODULES:
        src = read(ROOT / "js" / f"{name}.js")

        # dinamik import (notify.js) → paket içinden al
        src = src.replace(
            "const { openMeteo } = await import('./api.js');",
            "const { openMeteo } = __mods['api'];",
        )
        # tek dosyada service worker yok
        src = src.replace(
            "if ('serviceWorker' in navigator && location.protocol !== 'file:') {",
            "if (false) { // tek dosya: service worker yok",
        )
        # bildirim ikonları paket içinde yok
        src = re.sub(r"^\s*(icon|badge):\s*'\./icons/[^']+',\s*$", "", src, flags=re.M)

        # sınır verisi gömülü gelir
        src = src.replace(
            "const res = await fetch('./data/tr-provinces.geojson');\n      const gj = await res.json();",
            "const gj = window.__MH_GEOJSON || { type: 'FeatureCollection', features: [] };",
        )

        names = exports_of(src)
        src = re.sub(
            r"^export\s+(?=(?:async\s+)?(?:const|let|var|function|class)\b)", "", src, flags=re.M
        )

        def _imp(m: re.Match) -> str:
            names_in = " ".join(m.group(1).split())
            return f"const {{ {names_in} }} = __mods['{m.group(2)}'];"

        src = IMPORT_RE.sub(_imp, src)
        src = src.replace("</script>", "<\\/script>")

        ret = "{" + ", ".join(names) + "}" if names else "{}"
        chunks.append(
            f"\n/* ==== {name}.js ==== */\n__mods['{name}'] = (function () {{\n'use strict';\n"
            f"{src}\nreturn {ret};\n}})();"
        )
    return "\n".join(chunks)


def main() -> None:
    html = read(ROOT / "index.html")
    styles = read(ROOT / "css" / "styles.css")
    leaflet_css = read(ROOT / "vendor" / "leaflet" / "leaflet.css")
    leaflet_js = read(ROOT / "vendor" / "leaflet" / "leaflet.js")
    geojson = read(ROOT / "data" / "tr-provinces.geojson")
    icon_svg = read(ROOT / "icons" / "icon.svg")

    # JSON'u script içine güvenle göm
    geojson = geojson.replace("</", "<\\/")
    json.loads(geojson)  # geçerlilik kontrolü

    icon_b64 = base64.b64encode(icon_svg.encode("utf-8")).decode("ascii")

    html = html.replace(
        '<link rel="manifest" href="./manifest.webmanifest">\n'
        '<link rel="icon" href="./icons/icon.svg" type="image/svg+xml">\n'
        '<link rel="apple-touch-icon" href="./icons/icon-192.png">\n',
        f'<link rel="icon" href="data:image/svg+xml;base64,{icon_b64}">\n',
    )
    html = html.replace(
        '<link rel="stylesheet" href="./vendor/leaflet/leaflet.css">\n',
        f"<style>\n{leaflet_css}\n</style>\n",
    )
    html = re.sub(
        r'<link rel="stylesheet" href="\./css/styles\.css\?v=[\d.]+">',
        lambda m: f"<style>\n{styles}\n</style>",
        html,
    )
    html = html.replace(
        '<script src="./vendor/leaflet/leaflet.js"></script>',
        f"<script>window.__MH_GEOJSON = {geojson};</script>\n"
        f"<script>\n{leaflet_js}\n</script>",
    )
    html = re.sub(
        r'<script type="module" src="\./js/app\.js\?v=[\d.]+"></script>',
        lambda m: f"<script>\n{bundle()}\n</script>",
        html,
    )
    html = html.replace('<a class="brand" href="./">', '<a class="brand" href="#">')

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(html, encoding="utf-8")
    print(f"yazildi: {OUT}  ({OUT.stat().st_size/1024:.0f} KB)")


if __name__ == "__main__":
    main()
