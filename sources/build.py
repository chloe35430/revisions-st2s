#!/usr/bin/env python3
"""Assemble l'appli : dist/artifact.html (aperçu claude.ai) et dist/site/ (version installable hors ligne)."""
import hashlib, json, os, re
from pathlib import Path

ROOT = Path(__file__).parent
DIST = ROOT / "dist"; SITE = DIST / "site"
SITE.mkdir(parents=True, exist_ok=True)

FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700&family=Source+Sans+3:wght@400;600;700&family=JetBrains+Mono:wght@500&display=swap">'
css = (ROOT/"app.css").read_text()
body = (ROOT/"body.html").read_text()
data = (ROOT/"data.js").read_text()
app = (ROOT/"app.js").read_text()
courses = []
for f in sorted((ROOT/"cours").glob("*.html")):
    courses.append(f'<template id="cours-{f.stem}">\n{f.read_text()}\n</template>')

core = f"<style>\n{css}</style>\n\n{body}\n{''.join(courses)}\n<script>\n{data}\n{app}</script>\n"

# Vérifs simples : ids uniques
ids = re.findall(r'\{id:"([a-z0-9-]+)",t:', data)
assert len(ids) == len(set(ids)), "id de carte en double"
# Chaque carte est rangée dans une notion du programme (BO)
notions = re.findall(r'\["([a-z0-9]+-[a-z0-9]+)","', data)
assert len(notions) == len(set(notions)), "id de notion en double"
card_n = re.findall(r'\{id:"([a-z0-9-]+)",t:"[a-z]+",n:"([a-z0-9-]+)"', data)
assert len(card_n) == len(ids), "carte sans notion (ajouter n:\"…\")"
bad = [c for c, n in card_n if n not in notions]
assert not bad, f"notion inconnue pour : {bad}"

(DIST/"artifact.html").write_text('<title>Révisions ST2S</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n' + FONTS + "\n" + core)

version = hashlib.sha1(core.encode()).hexdigest()[:10]
head = f"""<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Révisions ST2S</title>
<meta name="description" content="Révisions de biologie et physiopathologie humaines (BPH) pour la première et la terminale ST2S : cours, cartes et QCM.">
<meta name="theme-color" content="#1f5e74">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon-192.png" type="image/png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Révisions ST2S">
{FONTS}
</head>
<body>
"""
(SITE/"index.html").write_text(head + core + "</body>\n</html>\n")

(SITE/"manifest.webmanifest").write_text(json.dumps({
  "name": "Révisions ST2S", "short_name": "Révisions ST2S", "lang": "fr",
  "start_url": "./", "scope": "./", "display": "standalone",
  "background_color": "#f3f5f2", "theme_color": "#1f5e74",
  "icons": [{"src": "icon-192.png", "sizes": "192x192", "type": "image/png"},
            {"src": "icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable"}]
}, ensure_ascii=False, indent=1))

(SITE/"sw.js").write_text(f"""// Version {version} : change à chaque publication, ce qui met l'appli à jour chez les élèves.
// La progression n'est pas dans ce cache mais dans le stockage local du navigateur : elle n'est jamais effacée par une mise à jour.
const CACHE = "st2s-{version}";
const FILES = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];
self.addEventListener("install", e => {{ e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); }});
self.addEventListener("activate", e => {{ e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k.startsWith("st2s-")).map(k => caches.delete(k)))).then(() => self.clients.claim())); }});
self.addEventListener("fetch", e => {{
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (req.mode === "navigate") {{
    // Page : réseau d'abord (contenu à jour), cache si hors ligne
    e.respondWith(fetch(req).then(r => {{ const cp = r.clone(); caches.open(CACHE).then(c => c.put("index.html", cp)); return r; }}).catch(() => caches.match("index.html")));
  }} else if (url.origin === location.origin || /fonts\\.(googleapis|gstatic)\\.com$/.test(url.hostname)) {{
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {{ if (r.ok || r.type === "opaque") {{ const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }} return r; }})));
  }}
}});
""")

# Icônes
from PIL import Image, ImageDraw, ImageFont
def icon(size, path):
    im = Image.new("RGB", (size, size), "#1f5e74"); d = ImageDraw.Draw(im)
    s = size/512
    d.rounded_rectangle([96*s, 120*s, 416*s, 392*s], radius=36*s, fill="#ffffff")
    d.rounded_rectangle([136*s, 92*s, 456*s, 364*s], radius=36*s, fill="#e1efe5", outline="#2f7d4f", width=int(10*s))
    try: f = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", int(92*s))
    except Exception: f = ImageFont.load_default()
    d.text((296*s, 228*s), "ST2S", fill="#1f5e74", font=f, anchor="mm")
    im.save(path)
icon(512, SITE/"icon-512.png"); icon(192, SITE/"icon-192.png"); icon(180, SITE/"apple-touch-icon.png")
print("ok", version, len(ids), "cartes")
