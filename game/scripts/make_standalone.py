#!/usr/bin/env python3
"""Assemble a single-file standalone HTML build of the game."""
import pathlib

ROOT = pathlib.Path("/home/z/my-project/game")
OUT = ROOT / "standalone.html"
BUNDLE_JS = pathlib.Path("/tmp/standalone/bundle.js").read_text(encoding="utf-8")
BUNDLE_CSS = pathlib.Path("/tmp/standalone/bundle.css").read_text(encoding="utf-8")

html = f"""<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>Последний бастион — выживание с видом сбоку</title>
<meta name="description" content="2D side-view игра: случайная катастрофа, случайный капитал в рублях — копайте, стройте, проводите свет и выживайте.">
<style>
{BUNDLE_CSS}
</style>
</head>
<body>
<div id="root"></div>
<script>
{BUNDLE_JS}
</script>
</body>
</html>
"""
OUT.write_text(html, encoding="utf-8")
print(f"written {OUT} ({OUT.stat().st_size} bytes)")
