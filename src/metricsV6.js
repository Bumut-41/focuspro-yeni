/**
 * FocusProLab skorlama V6 — DENEYSEL (yönetici paneli).
 *
 * Karar (16.12.2026): V6 = V5 hesabı + yaşa VE tempoya göre geç yanıt eşikleri
 * (klinik danışman önerisi). Kullanıcıya giden rapor V4 kalır.
 *
 * Yaş bandı (danışman tablosu): 6–9 · 10–12 · 13–17 · 18+
 * Not: V3/V4'ün ageBandKey'i çocuğu 7–9 / 10–12 ayırır; V6 bilerek danışmanın 6–9 sınırını kullanır.
 */

import { computeMetricsV4 } from "./metricsV4.js";
import { computeMetricsV5, packMetricsV5, resolveTrialTempo } from "./metricsV5.js";

/** Geç yanıt eşikleri (ms) — yaş bandı × tempo. */
export const V6_LATE_MS = Object.freeze({
  child_6_9: Object.freeze({ slow: 950, medium: 900, fast: 850 }),
  child_10_12: Object.freeze({ slow: 850, medium: 800, fast: 750 }),
  teen: Object.freeze({ slow: 750, medium: 700, fast: 650 }),
  adult: Object.freeze({ slow: 650, medium: 600, fast: 550 })
});

export function v6BandFromAge(age, profileKey = null) {
  const n = Number(age);
  if (Number.isFinite(n)) {
    if (n >= 18) return "adult";
    if (n >= 13) return "teen";
    if (n >= 10) return "child_10_12";
    return "child_6_9";
  }
  if (profileKey === "teen") return "teen";
  if (profileKey === "child") return "child_10_12";
  return "adult";
}

/** Deneme başına V6 geç eşiği. Tempo çözülemezse "orta". */
export function v6LateMsForTrial(trial, profile, age) {
  const band = v6BandFromAge(age, profile?.key);
  const table = V6_LATE_MS[band];
  const tempo = resolveTrialTempo(trial, profile);
  return table[tempo] ?? table.medium;
}

export function computeMetricsV6(logs, v4LateMs, pressTimeline = [], age = null, profile = null) {
  const v5 = computeMetricsV5(logs, v4LateMs, pressTimeline, age, profile, {
    lateMsForTrial: (t) => v6LateMsForTrial(t, profile, age)
  });
  const band = v6BandFromAge(age, profile?.key);
  return {
    ...v5,
    version: "v6",
    experimental: true,
    clinicalNorms: false,
    v6Band: band,
    tempoLateMs: { ...V6_LATE_MS[band] },
    scenarioVersion: profile?.scenarioVersion ?? null,
    flags: [
      "V6: V6 tempolu testlerde asıl rapor; eski tempolu testlerde asıl rapor V4.",
      `V6 T: geç yanıt eşiği yaş bandı (${band}) + tempo: ${Object.values(V6_LATE_MS[band]).join("/")} ms (yavaş/orta/hızlı).`,
      "V6 A / H / I: V5 ile aynı hesap (yalnızca geç eşik farklı).",
      String(profile?.scenarioVersion ?? "").startsWith("v6")
        ? `Oturum V6 tempo ile alındı${profile.scenarioVersion === "v6" ? " (ilk V6, 16–21 Ara)" : ""}.`
        : "UYARI: oturum V6 öncesi tempo ile alındı — V6 eşikleri bu tempo için tasarlanmadı.",
      "V6: klinik norm / tanı eşiği üretilmez."
    ]
  };
}

export function packMetricsV6(v6) {
  return { ...packMetricsV5(v6), version: "v6", v6Band: v6.v6Band, tempoLateMs: v6.tempoLateMs };
}

/** V4 · V5 · V6 yan yana (yönetici paneli). */
export function computeV4V5V6(logs, v4LateMs, pressTimeline = [], age = null, profile = null) {
  return {
    v4: computeMetricsV4(logs, v4LateMs, pressTimeline, age),
    v5: computeMetricsV5(logs, v4LateMs, pressTimeline, age, profile),
    v6: computeMetricsV6(logs, v4LateMs, pressTimeline, age, profile)
  };
}
