#!/usr/bin/env python3
"""Check Look Here's phrase list before committing. Run: python3 phrases/check.py

Every phrase row must have: a unique, permanent id (stars are saved by id), English, Spanish,
Mandarin in simplified and traditional characters with pinyin, and Cantonese with Jyutping.
Mandarin uses the polite 您; Jyutping syllables end in a tone number 1-6.
Plain Python 3, no packages, nothing to install. It only reads index.html.
"""
import re, sys, pathlib

html = (pathlib.Path(__file__).parent / "index.html").read_text(encoding="utf-8")
problems = []
ROW = re.compile(r'<li class="(ph|rp)" id="p-([a-z0-9-]+)"[^>]*>(.*?)</li>', re.S)
PARTS = {
    "English": r'<span class="en">([^<]+)</span>',
    "Spanish": r'data-l="es" lang="es">([^<]+)</span>',
    "Mandarin (simplified)": r'data-s="hans" lang="zh-Hans">([^<]+)</span>',
    "Mandarin (traditional)": r'data-s="hant" lang="zh-Hant">([^<]+)</span>',
    "Pinyin": r'lang="zh-Latn">([^<]+)</span>',
    "Cantonese": r'data-l="yue" lang="yue">([^<]+)</span>',
    "Jyutping": r'lang="yue-Latn">([^<]+)</span>',
}
seen, count = set(), {"ph": 0, "rp": 0}
for kind, pid, body in ROW.findall(html):
    count[kind] += 1
    if pid in seen: problems.append(f"p-{pid}: id used twice")
    seen.add(pid)
    got = {}
    for name, pat in PARTS.items():
        m = re.search(pat, body)
        if not m or not m.group(1).strip(): problems.append(f"p-{pid}: missing {name}")
        else: got[name] = m.group(1)
    if "你" in got.get("Mandarin (simplified)", ""): problems.append(f"p-{pid}: Mandarin uses 你; use the polite 您")
    jp = got.get("Jyutping", "")
    for syl in re.findall(r"[a-z]+\d?", jp.lower()):
        if syl != "e" and not re.fullmatch(r"[a-z]+[1-6]", syl): problems.append(f"p-{pid}: Jyutping syllable without a tone number: {syl}")

# every section bar link points at a real section
for target in re.findall(r'<a href="#(s-[a-z]+)"', html):
    if f'id="{target}"' not in html: problems.append(f"section bar links to #{target}, which doesn't exist")

print(f"{count['ph']} phrases, {count['rp']} reply tiles checked.")
if problems:
    print(f"{len(problems)} problem(s):"); print("\n".join("  " + p for p in problems)); sys.exit(1)
print("No problems.")
