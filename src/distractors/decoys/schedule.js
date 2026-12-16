/**
 * Hedef-benzeri simgeler (decoy) — hedefin ÜSTÜNDE ve ALTINDA çıkan, hedefe benzeyen
 * ama hedef olmayan mavi simgeler.
 *
 * Kararlar (Barış, 16.12.2026):
 * - 17 simgenin hepsi; hedef ile aynı boyut (140 px).
 * - Yalnızca GIF'li çeldirici bölümlerde (sessiz gif + sesli/sessiz gif); "sadece ses" ve
 *   pratikte YOK.
 * - Sıklık = GIF aralığı (4 sn) × 2,5 = her 10 sn'de bir → blok başına 18, toplam 36.
 * - Süre GIF'ler gibi 8 / 4 sn (sabit desen: 8, 8, 4).
 * - Üst/alt sırayla; sıra sabit (her simge 2 kez, listedeki ilk 2 simge 3 kez).
 *
 * ANA KURAL: Hedefin çevresindeki yasak bölgeye hiçbir şey girmez.
 *   Üst simgenin ALT kenarı ekran yüksekliğinin %30'unda, alt simgenin ÜST kenarı %70'inde
 *   sabitlenir (CSS: .decoy-slot--up / --down). Yasak bölge %32–%68 → her ekran boyunda dışarıda.
 *
 * Deterministik: Math.random yok; çizelge profil kurulurken bir kez üretilir.
 */

import { GIF_BEHAVIOR } from "../../gifPlacementCore.js";

/** Hedef: düz, dolu, yukarı bakan #2563EB üçgen — bu listede ASLA yok. */
const BLUE = "#2563EB";

export const DECOY_ITEMS = [
  { id: "kesik", shape: "triangle_dashed", color: BLUE },
  { id: "ici-beyaz", shape: "triangle_outline", color: BLUE },
  { id: "besgen", shape: "pentagon", color: BLUE },
  { id: "ters", shape: "triangle_down", color: BLUE },
  { id: "yana", shape: "triangle_right", color: BLUE },
  { id: "delikli", shape: "triangle_hole", color: BLUE },
  { id: "egik", shape: "triangle_tilt", color: BLUE },
  { id: "acik-mavi", shape: "triangle", color: "#60A5FA" },
  { id: "lacivert", shape: "triangle", color: "#1E3A8A" },
  { id: "yarim", shape: "decoy_triangle_half", color: BLUE },
  { id: "yuvarlak", shape: "decoy_triangle_rounded", color: BLUE },
  { id: "ikiz", shape: "decoy_triangle_twin", color: BLUE },
  { id: "cizgili", shape: "decoy_triangle_underline", color: BLUE },
  { id: "kum-saati", shape: "decoy_hourglass", color: BLUE },
  { id: "ic-ucgen", shape: "decoy_triangle_inner", color: BLUE },
  { id: "golgeli", shape: "decoy_triangle_shadow", color: BLUE },
  { id: "ok", shape: "decoy_arrow_up", color: BLUE }
];

export const DECOY_INTERVAL_MS = 10_000;
/** Blok başından ilk simgeye kadar (GIF'ler blok+4 sn'de başlıyor; aynı ana denk gelmesin). */
export const DECOY_FIRST_OFFSET_MS = 5_000;
export const DECOY_DURATION_PATTERN_MS = [8_000, 8_000, 4_000];

/** Yatay geçen GIF'ler (kedi / koşan) alt bantta geçerken alt bölgeye simge konmaz. */
function bottomCrossersIn(gifEvents, from, to) {
  return gifEvents.some(
    (ev) =>
      ev.at < to &&
      ev.at + ev.duration > from &&
      ev.items.some((it) => GIF_BEHAVIOR[it.key]?.movement === "horizontal" && Number(it.top) >= 50)
  );
}

/**
 * @param {{start:number,end:number}[]} blocks  GIF'li çeldirici blokları (ms)
 * @param {Array} gifEvents  profilin GIF olayları (çakışma kontrolü için)
 */
export function buildDecoyEvents(blocks, gifEvents) {
  const events = [];
  let n = 0;
  let nextZone = "up";
  for (const { start, end } of blocks) {
    for (let at = start + DECOY_FIRST_OFFSET_MS; at < end; at += DECOY_INTERVAL_MS) {
      const planned = DECOY_DURATION_PATTERN_MS[n % DECOY_DURATION_PATTERN_MS.length];
      const duration = Math.min(planned, end - at);
      let zone = nextZone;
      if (zone === "down" && bottomCrossersIn(gifEvents, at, at + duration)) zone = "up";
      const item = DECOY_ITEMS[n % DECOY_ITEMS.length];
      events.push({ id: `d-${n}`, at, duration, zone, decoyId: item.id, shape: item.shape, color: item.color });
      nextZone = zone === "up" ? "down" : "up";
      n += 1;
    }
  }
  return events;
}

/** Verilen anda ekranda olan simgeler. */
export function activeDecoysAt(decoyEvents, ms) {
  return (decoyEvents ?? []).filter((d) => ms >= d.at && ms < d.at + d.duration);
}
