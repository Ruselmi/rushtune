"""Cek apakah ada teks yang terlihat pengguna mengandung "ctx" (badge/label).

Jalankan: python scripts/check_visible_ctx.py
Semua file dibaca sebagai UTF-8; tidak mengubah apa pun.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TARGETS = ["web-ui/index.html"]

pattern_text = re.compile(r">([^<>]{0,80}[Cc][Tt][Xx][^<>]{0,80})<")
pattern_attr = re.compile(
    r'(aria-label|title|placeholder)="([^"]*[Cc][Tt][Xx][^"]*)"'
)

found = 0
for name in TARGETS:
    text = (ROOT / name).read_text(encoding="utf-8")
    for m in pattern_text.finditer(text):
        print(f"{name}: teks terlihat {m.group(1)!r}")
        found += 1
    for m in pattern_attr.finditer(text):
        print(f"{name}: atribut {m.group(1)}={m.group(2)!r}")
        found += 1

if found:
    print(f"Ditemukan {found} label terlihat yang memakai ctx/Ctx.")
    sys.exit(1)
print("OK: tidak ada label pengguna yang memakai ctx/Ctx.")
