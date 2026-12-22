/**
 * Aktif raporlama / kullanıcıya sunulan skor sürümü.
 *
 * 21.12.2026 kararı (Barış): ASIL RAPOR = V6 (`metricsV6.js`: V5 hesabı + yaş/tempo geç eşikleri).
 * Kural: raporun sürümünü TESTİN TEMPOSU belirler → reportScoringVersionForProfile():
 *   - V6 tempolu testler (scenarioVersion v6 / v6.1 / v6.2) → V6
 *   - Daha eski (V5 tempo) testler → V4 (eski danışan raporları sessizce değişmesin; V6
 *     eşikleri o tempo için tasarlanmadı)
 * V1–V5 araştırma / karşılaştırma için yönetici panelinde indirilebilir.
 */
export const ACTIVE_REPORT_SCORING_VERSION = "v6";
/** V6 öncesi tempolu testlerin rapor sürümü. */
export const LEGACY_TEMPO_REPORT_SCORING_VERSION = "v4";

export const LEGACY_SCORING_VERSIONS = ["v1", "v2", "v3"];

/** Araştırma paneli — canlı rapor sürümü değildir. */
export const EXPERIMENTAL_SCORING_VERSIONS = ["v5"];

/** Bir oturumun / profilin asıl rapor sürümü (testin temposuna göre). */
export function reportScoringVersionForProfile(profile) {
  const sv = String(profile?.scenarioVersion ?? "");
  return sv.startsWith("v6") ? ACTIVE_REPORT_SCORING_VERSION : LEGACY_TEMPO_REPORT_SCORING_VERSION;
}

export function resolveReportScoringVersion(requested) {
  if (["v6", "v5", "v4", "v3", "v2", "v1"].includes(requested)) {
    return requested;
  }
  return ACTIVE_REPORT_SCORING_VERSION;
}
