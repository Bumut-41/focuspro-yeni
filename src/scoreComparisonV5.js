/**
 * V4 (canlı) ↔ V5 (deneysel pilot) karşılaştırma.
 * Klinik norm / tanı eşiği üretmez. Kayıtlı skorları yazmaz.
 */

import { computeMetricsV4 } from "./metricsV4.js";
import { computeMetricsV5, packMetricsV5 } from "./metricsV5.js";

function safeNum(v) {
  return v == null || Number.isNaN(Number(v)) ? null : Number(v);
}

function packV4(v) {
  return {
    attention: v.attentionScore,
    timing: v.speedScore,
    impulsivity: v.impulseScore,
    hyperactivity: v.consistencyScore,
    overall: v.overallScore,
    timingUnavailable: v.timingUnavailable,
    timingReason: v.timingReason,
    timingRtStability: v.timingRtStability,
    timingLateResponse: v.timingLateResponse,
    medianRt: v.medianRt,
    meanRt: v.meanRt,
    rtStd: v.rtStd,
    cv: v.cv,
    rtN: v.rtN,
    lateRate: v.lateRate,
    omissionRate: v.omissionRate,
    version: "v4"
  };
}

function delta(a, b) {
  if (a == null || b == null || Number.isNaN(a) || Number.isNaN(b)) return null;
  return safeNum(b) - safeNum(a);
}

/**
 * Tek oturum V4 vs V5.
 * @param {object[]} logs
 * @param {number} lateMs profil.lateResponseMs
 * @param {number|null} age
 * @param {object[]} pressTimeline
 * @param {object|null} profile
 */
export function buildV4V5Comparison(logs, lateMs, age = null, pressTimeline = [], profile = null) {
  const v4m = computeMetricsV4(logs ?? [], lateMs, pressTimeline ?? [], age);
  const v5m = computeMetricsV5(logs ?? [], lateMs, pressTimeline ?? [], age, profile);
  const v4 = packV4(v4m);
  const v5 = packMetricsV5(v5m);

  return {
    v4,
    v5,
    delta: {
      attention: delta(v4.attention, v5.attention),
      timing: delta(v4.timing, v5.timing),
      impulsivity: delta(v4.impulsivity, v5.impulsivity),
      hyperactivity: delta(v4.hyperactivity, v5.hyperactivity),
      overall: delta(v4.overall, v5.overall),
      lateCount: delta(v4m.behaviors?.late, v5m.behaviors?.late),
      hitCount: delta(v4m.behaviors?.hits, v5m.behaviors?.hits)
    },
    counts: {
      v4: {
        hits: v4m.behaviors?.hits ?? null,
        late: v4m.behaviors?.late ?? null,
        omissions: v4m.behaviors?.omissions ?? null,
        falseAlarms: v4m.behaviors?.falseAlarms ?? null
      },
      v5: {
        hits: v5m.behaviors?.hits ?? null,
        late: v5m.behaviors?.late ?? null,
        omissions: v5m.behaviors?.omissions ?? null,
        falseAlarms: v5m.behaviors?.falseAlarms ?? null
      }
    },
    aInvariant: v5m.aInvariant,
    classificationSummary: v5m.classificationSummary,
    classificationEvents: v5m.classificationEvents,
    attentionParts: v5m.attentionParts,
    hyperParts: v5m.hyperParts,
    reasons: buildChangeReasons(v4, v5, v5m),
    experimental: true,
    clinicalNorms: false
  };
}

function buildChangeReasons(v4, v5, v5m) {
  const reasons = [];
  const dT = delta(v4.timing, v5.timing);
  const dA = delta(v4.attention, v5.attention);
  const dH = delta(v4.hyperactivity, v5.hyperactivity);
  const dI = delta(v4.impulsivity, v5.impulsivity);
  const sum = v5m.classificationSummary;

  if (sum && (sum.flippedHitToLate || sum.lateV4 !== sum.lateV5)) {
    reasons.push({
      index: "T",
      text: `Geç sayısı V4=${sum.lateV4} → V5=${sum.lateV5} (hit→geç: ${sum.flippedHitToLate}). Tempo eşikleri yetişkinde 700/650/600.`
    });
  }
  if (dT != null && dT !== 0) {
    reasons.push({
      index: "T",
      text: `T Δ=${dT > 0 ? "+" : ""}${dT} (stabilite+geç bileşen; ortalama hız puan değil).`
    });
  }
  if (dA != null && dA !== 0) {
    const p = v5m.attentionParts;
    reasons.push({
      index: "A",
      text: `A Δ=${dA > 0 ? "+" : ""}${dA}: yakalama ${p?.capture}, sürdürülmüş ${p?.sustained}, hızlı ${p?.fastTempo} (65/20/15 exploratory).`
    });
  } else {
    reasons.push({
      index: "A",
      text: "İhmal sayısı V4=V5; A farkı yalnızca çok-bileşenli formülden gelebilir."
    });
  }
  if (dI != null && dI !== 0) {
    reasons.push({ index: "I", text: `I Δ=${dI > 0 ? "+" : ""}${dI} — beklenmez (FA eşiğe bağlı değil).` });
  } else {
    reasons.push({ index: "I", text: "I değişmedi (yanlış alarm sayımı tempo eşiğinden bağımsız)." });
  }
  if (dH != null && dH !== 0) {
    const h = v5m.hyperParts;
    reasons.push({
      index: "H",
      text: `H Δ=${dH > 0 ? "+" : ""}${dH}: boş ${h?.idleScore} (×0.60) + çoklu ${h?.multiScore} (×0.40).`
    });
  }
  return reasons;
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const i = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return lo === hi ? sorted[lo] : sorted[lo] * (1 - (i - lo)) + sorted[hi] * (i - lo);
}

function distStats(values) {
  const nums = values.filter((v) => v != null && Number.isFinite(Number(v))).map(Number);
  if (!nums.length) {
    return { n: 0, mean: null, min: null, max: null, p25: null, p50: null, p75: null, ceilingAt100: 0, ceilingAt95: 0 };
  }
  const sorted = [...nums].sort((a, b) => a - b);
  const mean = nums.reduce((s, x) => s + x, 0) / nums.length;
  return {
    n: nums.length,
    mean,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    p25: percentile(sorted, 25),
    p50: percentile(sorted, 50),
    p75: percentile(sorted, 75),
    ceilingAt100: nums.filter((v) => v >= 100).length,
    ceilingAt95: nums.filter((v) => v >= 95).length
  };
}

function rankBy(rows, getter) {
  const scored = rows
    .map((r, idx) => ({ idx, id: r.id, name: r.name, value: getter(r) }))
    .filter((x) => x.value != null && Number.isFinite(x.value));
  scored.sort((a, b) => b.value - a.value);
  const rank = new Map();
  scored.forEach((x, i) => rank.set(x.id, i + 1));
  return rank;
}

/**
 * Pilot kohort özeti: tavan, dağılım, sıralama değişimi.
 * @param {object[]} comparisons buildV4V5Comparison sonuçları + {id,name}
 */
export function aggregateV5PilotReport(comparisons) {
  const ok = (comparisons || []).filter((r) => r && !r.error && r.v4 && r.v5);
  const pick = (path) =>
    ok.map((r) => {
      const [ver, key] = path.split(".");
      return r[ver]?.[key];
    });

  const indices = ["attention", "timing", "impulsivity", "hyperactivity", "overall"];
  const distribution = {};
  for (const key of indices) {
    distribution[key] = {
      v4: distStats(pick(`v4.${key}`)),
      v5: distStats(pick(`v5.${key}`))
    };
  }

  const rankV4 = rankBy(ok, (r) => r.v4?.overall);
  const rankV5 = rankBy(ok, (r) => r.v5?.overall);
  const rankChanges = ok.map((r) => {
    const a = rankV4.get(r.id);
    const b = rankV5.get(r.id);
    return {
      id: r.id,
      name: r.name,
      rankV4: a ?? null,
      rankV5: b ?? null,
      rankDelta: a != null && b != null ? a - b : null, // pozitif = V5'te yükseldi
      overallV4: r.v4?.overall ?? null,
      overallV5: r.v5?.overall ?? null
    };
  });

  const invariantFailures = ok.filter(
    (r) => r.aInvariant && (!r.aInvariant.omissionsMatch || !r.aInvariant.falseAlarmsMatch)
  );

  return {
    n: ok.length,
    distribution,
    rankChanges,
    ceiling: {
      overallV4_100: distribution.overall.v4.ceilingAt100,
      overallV5_100: distribution.overall.v5.ceilingAt100,
      overallV4_95: distribution.overall.v4.ceilingAt95,
      overallV5_95: distribution.overall.v5.ceilingAt95,
      attentionV4_100: distribution.attention.v4.ceilingAt100,
      attentionV5_100: distribution.attention.v5.ceilingAt100
    },
    invariantOk: invariantFailures.length === 0,
    invariantFailures: invariantFailures.map((r) => ({
      id: r.id,
      name: r.name,
      aInvariant: r.aInvariant
    })),
    note: "Deneysel pilot özeti. Klinik norm veya tanı eşiği değildir."
  };
}

export function formatScoreCell(v) {
  if (v == null || Number.isNaN(v)) return "—";
  return String(Math.round(v));
}

export function formatDelta(d) {
  if (d == null || Number.isNaN(d)) return "—";
  const r = Math.round(d);
  return r > 0 ? `+${r}` : String(r);
}
