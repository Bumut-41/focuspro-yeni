/**
 * Hedef-benzeri simge (decoy) denetimi — `npm run ci` içinde çalışır; hata varsa gönderim durur.
 * node scripts/check-decoys.mjs
 *
 * Denetlenen kurallar:
 *  1. ANA KURAL: hiçbir simge, hiçbir ekran boyunda hedefin yasak bölgesine (yükseklik %32–%68) girmez.
 *  2. Hedefin kendisi (düz dolu yukarı #2563EB üçgen) asla simge olarak çıkmaz.
 *  3. Simgeler yalnızca GIF'li çeldirici bloklarda; "sadece ses", temel, kapanış ve pratikte yok.
 *  4. Her 10 sn'de bir; blok başına 18, toplam 36; süreler 8/4 sn.
 *  5. 17 simgenin her biri en az 2 kez çıkar.
 *  6. Alt bölgedeki simge, alt banttan geçen yatay GIF (kedi/koşan) ile aynı anda olmaz.
 *  7. Aynı anda en fazla 1 simge.
 */

import { getProfile, getPracticeProfile, PROFILES } from "../src/profiles.js";
import { DECOY_ITEMS } from "../src/distractors/decoys/schedule.js";
import { GIF_BEHAVIOR } from "../src/gifPlacementCore.js";

const MIN = 60_000;
const SAFE_TOP = 0.32;
const SAFE_BOTTOM = 0.68;
const DECOY_PX = 140;
const UP_BOTTOM_EDGE = 0.3; // .decoy-slot--up { bottom: 70% }
const DOWN_TOP_EDGE = 0.7; // .decoy-slot--down { top: 70% }

const GIF_BLOCKS = {
  child: [
    [3 * MIN, 6 * MIN],
    [8 * MIN, 11 * MIN]
  ],
  teen: [
    [3 * MIN, 6 * MIN],
    [9 * MIN, 12 * MIN]
  ],
  adult: [
    [3 * MIN, 6 * MIN],
    [9 * MIN, 12 * MIN]
  ]
};

const errors = [];
const warnings = [];
const fail = (m) => errors.push(m);

// 1) Geometri — yaygın ekran yükseklikleri (telefon yatay → büyük monitör)
for (const H of [360, 480, 600, 720, 768, 844, 900, 1080, 1440]) {
  const up = { top: UP_BOTTOM_EDGE * H - DECOY_PX, bottom: UP_BOTTOM_EDGE * H };
  const down = { top: DOWN_TOP_EDGE * H, bottom: DOWN_TOP_EDGE * H + DECOY_PX };
  const safe = { top: SAFE_TOP * H, bottom: SAFE_BOTTOM * H };
  if (up.bottom > safe.top) fail(`Ekran ${H}px: üst simge yasak bölgeye giriyor`);
  if (down.top < safe.bottom) fail(`Ekran ${H}px: alt simge yasak bölgeye giriyor`);
}
// Kenardaki sabit GIF ile yatay yakınlık (yalnızca uyarı — çok dar telefonlar)
for (const W of [320, 360, 390, 430, 768, 900, 1366]) {
  const sideRight = 0.02 * W + Math.min(235, 0.28 * W);
  const decoyLeft = 0.5 * W - DECOY_PX / 2;
  if (decoyLeft < sideRight) warnings.push(`Genişlik ${W}px: simge ile kenar GIF'i ${Math.round(sideRight - decoyLeft)}px üst üste gelebilir`);
}

const isTarget = (d) => d.shape === "triangle" && String(d.color).toUpperCase() === "#2563EB";

for (const key of Object.keys(PROFILES)) {
  const p = getProfile(key);
  const ev = p.decoyEvents ?? [];
  const blocks = GIF_BLOCKS[key];
  if (ev.length !== 36) fail(`${key}: ${ev.length} simge (beklenen 36)`);

  const used = {};
  for (const d of ev) {
    if (isTarget(d)) fail(`${key}: ${d.id} hedefin kendisi!`);
    if (!blocks.some(([s, e]) => d.at >= s && d.at + d.duration <= e))
      fail(`${key}: ${d.id} (${d.at} ms) GIF'li blok dışına taşıyor`);
    if (![8000, 4000].includes(d.duration) && !blocks.some(([, e]) => d.at + d.duration === e))
      fail(`${key}: ${d.id} süresi ${d.duration} ms (8/4 sn olmalı)`);
    used[d.decoyId] = (used[d.decoyId] || 0) + 1;
    if (d.zone === "down") {
      const clash = p.gifEvents.some(
        (g) =>
          g.at < d.at + d.duration &&
          g.at + g.duration > d.at &&
          g.items.some((it) => GIF_BEHAVIOR[it.key]?.movement === "horizontal" && Number(it.top) >= 50)
      );
      if (clash) fail(`${key}: ${d.id} alt bölgede, alttan geçen GIF ile çakışıyor`);
    }
  }
  for (const it of DECOY_ITEMS) if ((used[it.id] || 0) < 2) fail(`${key}: "${it.id}" ${used[it.id] || 0} kez çıkıyor (en az 2)`);

  for (const [s, e] of blocks) {
    const inBlock = ev.filter((d) => d.at >= s && d.at < e).map((d) => d.at);
    if (inBlock.length !== 18) fail(`${key}: blok ${s / MIN}–${e / MIN} dk'da ${inBlock.length} simge (beklenen 18)`);
    for (let i = 1; i < inBlock.length; i++)
      if (inBlock[i] - inBlock[i - 1] !== 10_000) fail(`${key}: simge aralığı 10 sn değil (${inBlock[i - 1]} → ${inBlock[i]})`);
  }
  for (let t = 0; t < p.durationMs; t += 100) {
    if (ev.filter((d) => t >= d.at && t < d.at + d.duration).length > 1) {
      fail(`${key}: ${t} ms'de aynı anda 1'den fazla simge`);
      break;
    }
  }
  if ((getPracticeProfile(p).decoyEvents ?? []).length) fail(`${key}: pratikte simge var`);
}

if (DECOY_ITEMS.some(isTarget)) fail("DECOY_ITEMS içinde hedefin kendisi var");

for (const w of warnings) console.log("Uyarı:", w);
if (errors.length) {
  console.error("Hedef-benzeri simge denetimi BAŞARISIZ:");
  for (const e of errors) console.error(" -", e);
  process.exit(1);
}
console.log(`Tamam: hedef-benzeri simgeler — 3 yaş grubu × 36 simge, ana kural (yasak bölge) korunuyor.`);
