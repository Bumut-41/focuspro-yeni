/**
 * Yağış GIF'leri denetimi — `npm run ci` içinde; hata varsa gönderim durur.
 *  - Her yağış GIF'i her yaş grubunda tam 3 kez (eşitlik kararı, 16.12.2026)
 *  - İki bloğa yayılı (sessiz + kombine)
 *  - Yağış GIF'i asla sesli değil, yalnızca kenardan dikey düşer
 *  - Senaryo kuralları (validate-scenario) 0 uyarı
 */
import { execFileSync } from "node:child_process";
import { PROFILES, getProfile } from "../src/profiles.js";
import { RAIN_GIF_KEYS } from "../src/constants.js";

const errors = [];
for (const key of Object.keys(PROFILES)) {
  const p = getProfile(key);
  const firstGifPhaseEnd = 6 * 60_000;
  const c = {};
  const blocks = {};
  for (const ev of p.gifEvents)
    for (const it of ev.items) {
      if (!RAIN_GIF_KEYS.includes(it.key)) continue;
      c[it.key] = (c[it.key] ?? 0) + 1;
      blocks[ev.at < firstGifPhaseEnd ? "sessiz" : "kombine"] = true;
      if (it.silent === false) errors.push(`${key}: ${it.key} sesli çıkmış`);
      if (it.movement !== "vertical") errors.push(`${key}: ${it.key} dikey düşmüyor`);
      if (!["left", "right"].includes(it.area)) errors.push(`${key}: ${it.key} kenarda değil`);
    }
  for (const k of RAIN_GIF_KEYS) if ((c[k] ?? 0) !== 3) errors.push(`${key}: ${k} ${c[k] ?? 0} kez (3 olmalı)`);
  if (!blocks.sessiz || !blocks.kombine) errors.push(`${key}: yağış iki bloğa yayılmamış`);
}

const out = execFileSync(process.execPath, ["scripts/validate-scenario.mjs"], { encoding: "utf8" });
const m = out.match(/Toplam uyarı:\s*(\d+)/);
if (!m || Number(m[1]) !== 0) errors.push(`Senaryo kuralları: ${m ? m[1] : "?"} uyarı (validate-scenario)`);

if (errors.length) {
  console.error("Yağış GIF denetimi BAŞARISIZ:");
  for (const e of errors) console.error(" -", e);
  process.exit(1);
}
console.log("Tamam: yağış GIF'leri — 5 GIF × 3 kez, iki bloğa yayılı; senaryo kuralları 0 uyarı.");
