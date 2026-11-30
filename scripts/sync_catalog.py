#!/usr/bin/env python3
"""
Capten Express Wholesale Market — Auto-Catalog Sync Script
Scans raw_data/ subfolders, optimizes oversized photos for fast smartphone loading,
cleans product names, and generates data/catalog.json, data/catalog-fallback.js, and sitemap.xml.
"""

from __future__ import annotations

import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

try:
    from PIL import Image, ImageOps
    HAS_PIL = True
except ImportError:
    HAS_PIL = False

ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT_DIR / "raw_data"
DATA_DIR = ROOT_DIR / "data"
CATALOG_JSON = DATA_DIR / "catalog.json"
CATALOG_JS = DATA_DIR / "catalog-fallback.js"
CATEGORY_META_JSON = DATA_DIR / "category-meta.json"
SITEMAP_XML = ROOT_DIR / "sitemap.xml"
ROBOTS_TXT = ROOT_DIR / "robots.txt"

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif"}
MAX_DIMENSION = 1200
MAX_FILE_BYTES = 260 * 1024  # 260 KB threshold for auto-compression

CATEGORY_META = (
    json.loads(CATEGORY_META_JSON.read_text(encoding="utf-8"))
    if CATEGORY_META_JSON.exists()
    else {}
)


def detect_magic_ext(path: Path) -> str | None:
    try:
        head = path.read_bytes()[:16]
    except OSError:
        return None
    if len(head) < 4:
        return None
    if head[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if head[:4] == b"\x89PNG":
        return ".png"
    if head[:4] == b"RIFF" and len(head) >= 12 and head[8:12] == b"WEBP":
        return ".webp"
    if head[:3] == b"GIF":
        return ".gif"
    if len(head) >= 12 and (b"ftypavif" in head[4:12] or b"ftypavis" in head[4:12]):
        return ".avif"
    return None


def safe_filename(file_path: Path) -> Path:
    """Fix missing extensions or '#' characters in filenames cleanly."""
    name = file_path.name
    ext = file_path.suffix.lower()
    if ext not in IMAGE_EXTS:
        detected = detect_magic_ext(file_path)
        if not detected:
            return file_path
        stem = re.sub(r"[_.!]+$", "", name)
        stem = re.sub(r"\.com$", "", stem, flags=re.IGNORECASE)
        new_name = f"{stem or 'item'}{detected}"
    else:
        new_name = name

    cleaned = new_name.replace("#", "").strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    if cleaned.startswith("."):
        cleaned = "item" + cleaned

    if cleaned != name:
        target = file_path.with_name(cleaned)
        if target.exists() and target != file_path:
            stem = target.stem
            suf = target.suffix
            idx = 2
            while target.with_name(f"{stem} ({idx}){suf}").exists():
                idx += 1
            target = target.with_name(f"{stem} ({idx}){suf}")
        file_path.rename(target)
        return target
    return file_path


def maybe_optimize_image(file_path: Path) -> Path:
    """Compress oversized uploaded photos (>260 KB or >1200px) into lightweight WebP."""
    if not HAS_PIL:
        return file_path
    ext = file_path.suffix.lower()
    if ext in {".avif", ".gif"}:
        return file_path
    try:
        size = file_path.stat().st_size
        with Image.open(file_path) as img:
            img = ImageOps.exif_transpose(img)
            w, h = img.size
            if size <= MAX_FILE_BYTES and max(w, h) <= MAX_DIMENSION:
                return file_path
            if max(w, h) > MAX_DIMENSION:
                img.thumbnail((MAX_DIMENSION, MAX_DIMENSION), Image.Resampling.LANCZOS)
            if img.mode not in ("RGB", "RGBA"):
                img = img.convert("RGB")
            target = file_path.with_suffix(".webp")
            if target != file_path and target.exists():
                stem = target.stem
                idx = 2
                while target.with_name(f"{stem} ({idx}).webp").exists():
                    idx += 1
                target = target.with_name(f"{stem} ({idx}).webp")
            img.save(target, format="WEBP", quality=82, method=6)
        if target != file_path and file_path.exists():
            file_path.unlink()
        return target
    except Exception as exc:
        print(f"Warning: could not optimize {file_path.name}: {exc}", file=sys.stderr)
        return file_path


def get_category_info(folder_name: str) -> dict:
    key = folder_name.strip().lower()
    if key in CATEGORY_META:
        meta = CATEGORY_META[key]
        return {
            "id": folder_name,
            "code": meta["code"],
            "order": meta["order"],
            "names": {
                "en": meta["en"],
                "hi": meta["hi"],
                "bn": meta["bn"],
            },
        }
    clean = re.sub(r"[-_]+", " ", folder_name).replace("'", "").strip().title()
    words = [w for w in clean.split() if w]
    if len(words) >= 2:
        code = (words[0][0] + words[1][0]).upper()
    elif words:
        code = words[0][:2].upper()
    else:
        code = "PR"
    return {
        "id": folder_name,
        "code": code,
        "order": 50,
        "names": {
            "en": clean or folder_name,
            "hi": clean or folder_name,
            "bn": clean or folder_name,
        },
    }


def clean_product_title(filename: str, cat_label_en: str, sku: str) -> tuple[str, bool]:
    stem = Path(filename).stem
    # Remove leading/trailing punctuation
    s = stem.strip(" -_.")
    # Remove UUIDs
    s = re.sub(r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b", "", s)
    # Remove Flipkart / ecommerce suffix hashes
    s = re.sub(r"-(?:resized-)?original-imah[a-z0-9]+.*$", "", s, flags=re.IGNORECASE)
    s = re.sub(r"-(?:resized-)?original-imaf[a-z0-9]+.*$", "", s, flags=re.IGNORECASE)
    s = re.sub(r"-(?:resized-)?original-imae[a-z0-9]+.*$", "", s, flags=re.IGNORECASE)
    s = re.sub(r"_[A-Z]{2}_[A-Z0-9_]+$", "", s)
    s = re.sub(r"\b[a-z0-9]{5,}_512\b", "", s, flags=re.IGNORECASE)
    s = re.sub(r"_[0-9]+x[0-9]+px\b", "", s, flags=re.IGNORECASE)
    # Replace separators
    s = re.sub(r"[_-]+", " ", s)
    # Strip emojis & non-ASCII decorative symbols while preserving readable Latin text
    s = re.sub(r"[^\x20-\x7E]+", " ", s)
    # Remove trailing copy numbers like (1) or (2) if preceded by generic terms
    s = re.sub(r"\b(download|image|img|photo|pic|whatsapp image)\b", "", s, flags=re.IGNORECASE)
    s = re.sub(r"\(\s*\d+\s*\)", "", s)
    s = re.sub(r"\s+", " ", s).strip(" -_.,:;!?|/")

    # Discard gibberish / marketplace code-only strings
    letters = re.findall(r"[A-Za-z]{2,}", s)
    meaningful = [w for w in letters if not re.fullmatch(r"[0-9a-fA-F]{5,}", w)]
    if len(s) < 4 or len(meaningful) == 0:
        short_cat = cat_label_en.split("&")[0].strip()
        return f"{short_cat} - Design {sku}", True

    # Trim overly long SEO Pinterest titles gracefully
    if len(s) > 64:
        cut = s[:64].rsplit(" ", 1)[0].strip(" -_.,:;|/")
        s = cut if len(cut) >= 12 else s[:64].strip()

    # Title-case only if fully lowercase/uppercase
    if s == s.lower() or s == s.upper():
        s = " ".join(w.capitalize() if not w.isupper() or len(w) > 3 else w for w in s.split())

    return s, False


def encode_rel_path(parts: list[str]) -> str:
    return "/".join(quote(p, safe="") for p in parts)


def infer_base_url() -> str:
    custom = os.environ.get("SITE_BASE_URL", "").strip()
    if custom:
        return custom.rstrip("/") + "/"
    repo = os.environ.get("GITHUB_REPOSITORY", "").strip()
    if "/" in repo:
        owner, name = repo.split("/", 1)
        if name.lower() == f"{owner.lower()}.github.io":
            return f"https://{owner}.github.io/"
        return f"https://{owner}.github.io/{name}/"
    return "https://captenexpress.github.io/"


def main() -> None:
    if not RAW_DIR.exists():
        print(f"Missing raw_data directory at {RAW_DIR}", file=sys.stderr)
        sys.exit(1)

    DATA_DIR.mkdir(parents=True, exist_ok=True)

    categories_list = []
    items_list = []
    raw_paths = []

    folders = sorted([p for p in RAW_DIR.iterdir() if p.is_dir()], key=lambda p: p.name.lower())

    for folder in folders:
        cat_info = get_category_info(folder.name)
        valid_files = []
        for entry in sorted(folder.iterdir(), key=lambda p: p.name.lower()):
            if not entry.is_file():
                continue
            if entry.name.startswith(".") or entry.name.lower() in {"thumbs.db", "desktop.ini"}:
                continue
            fixed = safe_filename(entry)
            if fixed.suffix.lower() not in IMAGE_EXTS:
                continue
            optimized = maybe_optimize_image(fixed)
            valid_files.append(optimized)

        cat_items = []
        for idx, img_path in enumerate(sorted(valid_files, key=lambda p: p.name.lower()), start=1):
            sku = f"CE-{cat_info['code']}-{idx:03d}"
            title, is_generic = clean_product_title(img_path.name, cat_info["names"]["en"], sku)
            rel_raw = f"raw_data/{folder.name}/{img_path.name}"
            rel_url = encode_rel_path(["raw_data", folder.name, img_path.name])
            raw_paths.append(rel_raw)
            item = {
                "id": f"{folder.name}/{img_path.name}",
                "sku": sku,
                "category": folder.name,
                "categoryCode": cat_info["code"],
                "title": title,
                "isAutoTitle": is_generic,
                "image": rel_url,
                "rawPath": rel_raw,
            }
            cat_items.append(item)
            items_list.append(item)

        if cat_items:
            categories_list.append({
                "id": folder.name,
                "code": cat_info["code"],
                "order": cat_info["order"],
                "names": cat_info["names"],
                "count": len(cat_items),
            })

    categories_list.sort(key=lambda c: (c["order"], c["names"]["en"].lower()))

    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    payload = {
        "brand": "Capten Express Wholesale Market",
        "generatedAt": generated_at,
        "totalProducts": len(items_list),
        "categories": categories_list,
        "items": items_list,
    }

    CATALOG_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    CATALOG_JS.write_text(
        "// Auto-generated catalog fallback for instant offline/file:// loading\n"
        f"window.CAPTEN_CATALOG = {json.dumps(payload, ensure_ascii=False)};\n",
        encoding="utf-8",
    )

    # Update sitemap.xml
    base_url = infer_base_url()
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    sitemap_lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
        '        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
        "  <url>",
        f"    <loc>{base_url}</loc>",
        f"    <lastmod>{today}</lastmod>",
        "    <changefreq>daily</changefreq>",
        "    <priority>1.0</priority>",
        "    <image:image>",
        f"      <image:loc>{base_url}assets/brand/capten-logo.png</image:loc>",
        "      <image:title>Capten Express Wholesale Market Logo</image:title>",
        "    </image:image>",
        "  </url>",
    ]
    for cat in categories_list:
        sitemap_lines.extend([
            "  <url>",
            f"    <loc>{base_url}?category={quote(cat['id'])}</loc>",
            f"    <lastmod>{today}</lastmod>",
            "    <changefreq>daily</changefreq>",
            "    <priority>0.85</priority>",
            "  </url>",
        ])
    sitemap_lines.append("</urlset>\n")
    SITEMAP_XML.write_text("\n".join(sitemap_lines), encoding="utf-8")

    # Update robots.txt sitemap line cleanly
    ROBOTS_TXT.write_text(
        "User-agent: *\n"
        "Allow: /\n\n"
        "# Capten Express Wholesale Market — Thakurganj, Urdu Colony Road, Pin 855116\n"
        "# Supply Area: Kishanganj & Bahadurganj, Bihar\n"
        f"Sitemap: {base_url}sitemap.xml\n",
        encoding="utf-8",
    )

    # Upgrade OG / Twitter image tags to absolute URL when running in GitHub Actions
    index_html = ROOT_DIR / "index.html"
    if (os.environ.get("GITHUB_REPOSITORY") or os.environ.get("SITE_BASE_URL")) and index_html.exists():
        html_text = index_html.read_text(encoding="utf-8")
        abs_logo = f"{base_url}assets/brand/capten-logo.png"
        html_text = re.sub(
            r'(<meta\s+(?:property="og:image"|name="twitter:image")\s+content=")[^"]*(")',
            rf"\g<1>{abs_logo}\g<2>",
            html_text,
        )
        index_html.write_text(html_text, encoding="utf-8")

    print(f"Synced {len(items_list)} products across {len(categories_list)} active categories.")


if __name__ == "__main__":
    main()
