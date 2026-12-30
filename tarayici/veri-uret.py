#!/usr/bin/env python3
"""Tarayıcı atölyesinin verisini (app/veri.js) config/ klasöründen üretir.
İngilizce oda, ajan ve rol adları veri-en.json içindedir.
Çalıştır: python3 tarayici/veri-uret.py
SPDX-License-Identifier: AGPL-3.0-or-later
"""
import json
from pathlib import Path

BURASI = Path(__file__).resolve().parent
CONFIG = BURASI.parent / "config"


def oku(ad):
    return (CONFIG / ad).read_text(encoding="utf-8")


ayar = json.loads(oku("agents.json"))
kisit = json.loads(oku("yaratici-kisitlar.json"))
en = json.loads((BURASI / "veri-en.json").read_text(encoding="utf-8"))
kartlar = next(v for v in kisit.values() if isinstance(v, list))

veri = {
    "surum": ayar["version"],
    "departmanlar": [{"id": d["id"], "ad": {"tr": d["name"], "en": en["odalar"].get(d["id"], d["name"])}} for d in ayar["departments"]],
    "ajanlar": [
        {
            "id": a["id"],
            "dept": a["department"],
            "tier": a["model_tier"],
            "ad": {"tr": a["name"], "en": en["ajanlar"][a["id"]][0]},
            "rol": {"tr": a["role_title"], "en": en["ajanlar"][a["id"]][1]},
            "sistem": a["system_prompt"],
        }
        for a in ayar["agents"]
        if a["id"] in en["ajanlar"]  # yalnız İngilizcesi hazır olan ajanlar tarayıcı sürümüne girer
    ],
    "kartlar": [{"no": k["no"], "alan": k["alan"], "kart": k["kart"]} for k in kartlar],
    "manifesto": {"tr": oku("manifesto.md"), "en": oku("manifesto.en.md")},
    "ilkeler": {"tr": oku("ilkeler.md"), "en": oku("ilkeler.en.md")},
}

cikti = (
    "// Stüdyo OS tarayıcı sürümü: config/ klasöründen üretildi (veri-uret.py). Elle düzenleme.\n"
    "// SPDX-License-Identifier: AGPL-3.0-or-later\n"
    "export const VERI = " + json.dumps(veri, ensure_ascii=False, indent=0) + ";\n"
)
(BURASI / "app" / "veri.js").write_text(cikti, encoding="utf-8")
print(f"veri.js: {len(veri['ajanlar'])} ajan, {len(veri['kartlar'])} kart")
