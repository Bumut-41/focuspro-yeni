import { reportScoringVersionForProfile } from "./scoringVersion.js";
import { getStrings } from "./i18n/index.js";
import {
  fillTemplate,
  getDistractorMatrixLabels,
  getEffectBandLabels,
  getSustainCellLabels,
  localizePhaseSectionName
} from "./i18n/reportPdfStrings.js";
import { buildPhaseComment } from "./report/phaseComments.js";
import { distractorEffectBand } from "./report/scoreTiers.js";
import { timelineForLogs } from "./report/timelineFilter.js";
import {
  computeMetrics,
  countTrialBehaviors,
  getAttentionLevelText,
  getImpulsivityLevelText,
  getOverallRiskText,
  riskLabel
} from "./metrics.js";
import { computeMetricsV2 } from "./metricsV2.js";
import { computeMetricsV3 } from "./metricsV3.js";
import { computeMetricsV4 } from "./metricsV4.js";
import { computeMetricsV5 } from "./metricsV5.js";
import { computeMetricsV6 } from "./metricsV6.js";
import { getBaselineAndClosingBuckets } from "./report/phaseBuckets.js";
import { buildReportPhaseBuckets, logsForBucket } from "./report/phaseBuckets.js";
import { normLevelFromZ, normLevelTextFromZ, normZScore } from "./reportNorms.js";

function inverseNormalCDF(p) {
  if (p <= 0 || p >= 1) return 0;
  const a1 = -39.6968302866538;
  const a2 = 220.946098424521;
  const a3 = -275.928510446969;
  const a4 = 138.357751867269;
  const a5 = -30.6647980661472;
  const a6 = 2.50662827745924;
  const b1 = -54.4760987982241;
  const b2 = 161.585836858041;
  const b3 = -155.698979859887;
  const b4 = 66.8013118877197;
  const b5 = -13.2806815528857;
  const c1 = -0.00778489400243029;
  const c2 = -0.322396458041136;
  const c3 = -2.40075827716184;
  const c4 = -2.54973253934373;
  const c5 = 4.37466414146497;
  const c6 = 2.93816398269878;
  const d1 = 0.00778469570904146;
  const d2 = 0.32246712907004;
  const d3 = 2.445134137143;
  const d4 = 3.75440866190742;
  const pLow = 0.02425;
  const pHigh = 1 - pLow;
  let q;
  let r;
  if (p < pLow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) / ((((d1 * q + d2) * q + d3) * q + d4) * q + 1);
  }
  if (p <= pHigh) {
    q = p - 0.5;
    r = q * q;
    return (((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q / (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1);
  }
  q = Math.sqrt(-2 * Math.log(1 - p));
  return -(((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) / ((((d1 * q + d2) * q + d3) * q + d4) * q + 1);
}

function correctedRate(rate, total) {
  if (!total || total <= 0) return 0.5;
  if (rate <= 0) return 0.5 / total;
  if (rate >= 1) return 1 - 0.5 / total;
  return rate;
}

function normalizeMetricOptions(third, fourth) {
  if (Array.isArray(third)) return { pressTimeline: third, age: fourth ?? null, locale: "tr" };
  if (third && typeof third === "object") {
    return {
      pressTimeline: third.pressTimeline ?? [],
      age: third.age ?? null,
      locale: third.locale ?? "tr"
    };
  }
  return { pressTimeline: [], age: fourth ?? null, locale: "tr" };
}

export function timelineForBucket(pressTimeline, bucket) {
  const names = new Set(bucket.phaseNames);
  return (pressTimeline ?? []).filter((p) => p.section && names.has(p.section));
}

/** Katılımcı raporu — tek kaynak (UI, PDF, DB). */
/** Kullanıcıya sunulan metrikler — aktif rapor sürümü (V4). V1–V3 motorları saklı kalır. */
/**
 * Asıl rapor metrikleri — sürümü testin temposu belirler (scoringVersion.js).
 * V6 tempolu test → V6; daha eski → V4. `profile` verilmezse V4 (geriye uyum).
 */
export function computeReportDetailedMetrics(logs, lateMs, metricOptions = null, age = null, profile = null) {
  if (profile && reportScoringVersionForProfile(profile) === "v6") {
    return computeDetailedMetricsV6(logs, lateMs, metricOptions, age, profile);
  }
  return computeDetailedMetricsV4(logs, lateMs, metricOptions, age);
}

export function computeReportMetrics(logs, lateMs, metricOptions = null, age = null, profile = null) {
  const m = computeReportDetailedMetrics(logs, lateMs, metricOptions, age, profile);
  return { ...m, scoringVersion: profile ? reportScoringVersionForProfile(profile) : "v4" };
}

/**
 * V2 deneme metrikleri — V1 computeDetailedMetrics üzerine T/overall (ve ortak A/I/H) V2 ile yazılır.
 * Faz grafikleri / klinik anlatım V1 yapısını kullanmaya devam edebilir; ana skorlar V2 olur.
 */
export function computeDetailedMetricsV2(logs, lateMs, metricOptions = null, age = null) {
  const opts = normalizeMetricOptions(metricOptions, age);
  const v1 = computeDetailedMetrics(logs, lateMs, opts, age);
  const v2 = computeMetricsV2(logs, lateMs, opts.pressTimeline ?? []);
  return {
    ...v1,
    attentionScore: v2.attentionScore,
    impulseScore: v2.impulseScore,
    speedScore: v2.speedScore,
    consistencyScore: v2.consistencyScore,
    overallScore: v2.overallScore,
    timingOnTimeHit: null,
    timingRtSpeed: v2.timingRtSpeed,
    timingLateResponse: v2.timingLateResponse,
    timingRtStability: v2.timingRtStability,
    avgReaction: v2.meanRt ?? v1.avgReaction,
    medianReaction: v2.medianRt ?? v1.medianReaction,
    rtStd: v2.rtStd ?? v1.rtStd,
    timingUnavailable: v2.timingUnavailable,
    timingReason: v2.timingReason,
    overallUnavailable: v2.overallUnavailable,
    rushUnder150: v2.rushUnder150,
    version: "v2",
    flags: [...(v1.flags || []), ...(v2.flags || [])]
  };
}

/**
 * V3 deneme metrikleri — keyfî RT hız merkezi yok; ham medyan RT + yaş bandı tanımlayıcı.
 */
export function computeDetailedMetricsV3(logs, lateMs, metricOptions = null, age = null) {
  const opts = normalizeMetricOptions(metricOptions, age);
  const v1 = computeDetailedMetrics(logs, lateMs, opts, age);
  const v3 = computeMetricsV3(logs, lateMs, opts.pressTimeline ?? [], opts.age ?? age);
  return {
    ...v1,
    attentionScore: v3.attentionScore,
    impulseScore: v3.impulseScore,
    speedScore: v3.speedScore,
    consistencyScore: v3.consistencyScore,
    overallScore: v3.overallScore,
    timingOnTimeHit: null,
    timingRtSpeed: null,
    timingLateResponse: v3.timingLateResponse,
    timingRtStability: v3.timingRtStability,
    avgReaction: v3.meanRt ?? v1.avgReaction,
    medianReaction: v3.medianRt ?? v1.medianReaction,
    rtStd: v3.rtStd ?? v1.rtStd,
    timingUnavailable: v3.timingUnavailable,
    timingReason: v3.timingReason,
    overallUnavailable: v3.overallUnavailable,
    rushUnder150: v3.rushUnder150,
    ageBand: v3.ageBand,
    ageBandLabel: v3.ageBandLabel,
    ageReferenceRtMs: v3.ageReferenceRtMs,
    stabilityK: v3.stabilityK,
    rtSpeedScored: false,
    overlap: v3.overlap,
    cv: v3.cv,
    version: "v3",
    flags: [...(v1.flags || []), ...(v3.flags || [])]
  };
}

/** V4 — skor V3 ile aynı; rapor katmanı (pdf) V4 metinlerini kullanır. */
export function computeDetailedMetricsV4(logs, lateMs, metricOptions = null, age = null) {
  const opts = normalizeMetricOptions(metricOptions, age);
  const base = computeDetailedMetricsV3(logs, lateMs, opts, age);
  const v4 = computeMetricsV4(logs, lateMs, opts.pressTimeline ?? [], opts.age ?? age);
  return {
    ...base,
    ...v4,
    attentionScore: v4.attentionScore,
    impulseScore: v4.impulseScore,
    speedScore: v4.speedScore,
    consistencyScore: v4.consistencyScore,
    overallScore: v4.overallScore,
    version: "v4",
    flags: [...(base.flags || []).filter((f) => !String(f).startsWith("V3:")), ...(v4.flags || [])]
  };
}

/**
 * V5 deneysel — kullanıcı raporu / Storage / e-posta için kullanılmaz.
 * @param {object|null} [profile] tempo bazlı T için (yetişkin)
 */
export function computeDetailedMetricsV5(logs, lateMs, metricOptions = null, age = null, profile = null) {
  const opts = normalizeMetricOptions(metricOptions, age);
  const base = computeDetailedMetricsV4(logs, lateMs, opts, age);
  const v5 = computeMetricsV5(logs, lateMs, opts.pressTimeline ?? [], opts.age ?? age, profile);
  return {
    ...base,
    ...v5,
    attentionScore: v5.attentionScore,
    impulseScore: v5.impulseScore,
    speedScore: v5.speedScore,
    consistencyScore: v5.consistencyScore,
    overallScore: v5.overallScore,
    version: "v5",
    experimental: true,
    flags: [
      ...(base.flags || []).filter((f) => !String(f).startsWith("V4:") && !String(f).startsWith("V3:")),
      ...(v5.flags || [])
    ]
  };
}

/** V6 deneysel: V5 + yaş/tempo geç eşikleri (src/metricsV6.js). */
export function computeDetailedMetricsV6(logs, lateMs, metricOptions = null, age = null, profile = null) {
  const opts = normalizeMetricOptions(metricOptions, age);
  const base = computeDetailedMetricsV4(logs, lateMs, opts, age);
  const v6 = computeMetricsV6(logs, lateMs, opts.pressTimeline ?? [], opts.age ?? age, profile);
  return {
    ...base,
    ...v6,
    attentionScore: v6.attentionScore,
    impulseScore: v6.impulseScore,
    speedScore: v6.speedScore,
    consistencyScore: v6.consistencyScore,
    overallScore: v6.overallScore,
    version: "v6",
    experimental: true,
    flags: [
      ...(base.flags || []).filter((f) => !String(f).startsWith("V4:") && !String(f).startsWith("V3:")),
      ...(v6.flags || [])
    ]
  };
}

/** Genişletilmiş metrikler (d-prime, davranış sayımları, dört endeks). */
export function computeDetailedMetrics(logs, lateMs, metricOptions = null, age = null) {
  const opts = normalizeMetricOptions(metricOptions, age);
  const base = computeMetrics(logs, lateMs, opts);
  const targets = logs.filter((t) => t.isTarget);
  const nonT = logs.filter((t) => !t.isTarget);
  const hits = targets.filter((t) => t.responded && t.reactionTime <= lateMs);
  const allTargetResp = targets.filter((t) => t.responded);
  const omissions = targets.filter((t) => !t.responded);
  const late = targets.filter((t) => t.responded && t.reactionTime > lateMs);
  const fa = nonT.filter((t) => t.responded);
  const correctRej = nonT.filter((t) => !t.responded);
  const multi = logs.filter((t) => t.responseCount > 1);
  const hitRateRaw = targets.length ? allTargetResp.length / targets.length : 0;
  const faRateRaw = nonT.length ? fa.length / nonT.length : 0;
  const targetRespRate = targets.length ? allTargetResp.length / targets.length : 0;
  const zHit = inverseNormalCDF(correctedRate(hitRateRaw, targets.length));
  const zFa = inverseNormalCDF(correctedRate(faRateRaw, nonT.length));
  const dPrime = Number((zHit - zFa).toFixed(2));
  const criterionC = Number((-0.5 * (zHit + zFa)).toFixed(2));
  const beta =
    Math.abs(dPrime) > 0.05 ? Number(Math.exp(-criterionC * dPrime).toFixed(2)) : null;

  let perseverationCount = 0;
  for (let i = 1; i < logs.length; i++) {
    const prev = logs[i - 1];
    const cur = logs[i];
    if (!cur.isTarget && cur.responded && !prev.isTarget && prev.responded) perseverationCount++;
  }
  const perseverationRate = logs.length ? (perseverationCount / logs.length) * 100 : 0;

  return {
    ...base,
    targets: targets.length,
    nonTargets: nonT.length,
    correctHits: hits.length,
    correctRejects: correctRej.length,
    omissions: omissions.length,
    lateResponses: late.length,
    impulsiveErrors: fa.length,
    multiPress: multi.length,
    hitRate: targets.length ? hitRateRaw * 100 : 0,
    commissionRate: faRateRaw * 100,
    perseverationCount,
    perseverationRate,
    dPrime,
    criterionC,
    beta
  };
}

export function shortPhaseLabel(name) {
  const s = (name || "").replace(/^[^—]+—\s*/, "").trim();
  return s.length > 28 ? `${s.slice(0, 26)}…` : s;
}

/** Faz adından norm tablosu anahtarı */
export function mapSectionToNormPhase(sectionName) {
  const s = (sectionName || "").toLowerCase();
  if (s.includes("sessiz + sesli") || s.includes("sesli gif")) return "kombine2";
  if (s.includes("sessiz gif")) return /3–6|3-6|6–9|6-9/.test(s) ? "gorsel1" : "gorsel2";
  if (s.includes("sadece ses")) return /6–8|6-8|6–9|6-9/.test(s) ? "isitsel1" : "isitsel2";
  if (/11–12|12–13|13–14|14–15|11-12|12-13/.test(s)) return "temel2";
  if (/8–11|8-11|9–12|9-12/.test(s)) return "kombine1";
  if (/0–1|1–2|2–3|0-1|1-2|2-3/.test(s) && !s.includes("gif") && !s.includes("ses")) return "temel1";
  const k = reportPhaseKey(sectionName);
  return k === "other" ? "temel1" : k;
}

/** 8 grafik noktası — temel 3 + 3 çeldirici + kapanış 2. */
export function getAllPhaseChartScores(logs, profile) {
  return getReportPhaseChartScores(logs, profile);
}

export function getReportPhaseChartScores(logs, profile, age = null, pressTimeline = [], locale = "tr") {
  // PDF ana skorları V4 — faz grafikleri de aynı motoru kullanmalı (V1 ile T sapması oluşmasın)
  return buildReportPhaseBuckets(profile, locale)
    .map((bucket) => {
      const list = logsForBucket(logs, bucket);
      if (!list.length) return null;
      const tl = timelineForBucket(pressTimeline, bucket);
      const m = computeReportDetailedMetrics(list, profile.lateResponseMs, { pressTimeline: tl, age, locale }, age, profile);
      const sc = getScores(m);
      return {
        label: bucket.label,
        axisLabel: bucket.axisLabel,
        phaseKey: bucket.phaseKey,
        attention: sc.attention,
        timing: sc.timing,
        impulsivity: sc.impulsivity,
        hyperactivity: sc.hyperactivity
      };
    })
    .filter(Boolean);
}

export function computeValidityFlags(logs, metrics, profile, locale = "tr") {
  const vm = getStrings(locale).metrics;
  const flags = [];
  // Yetişkin/ergen ramp fazları 30 sn dilimler; boş dilim uyarısı yanıltıcı olabilir — 8 rapor kutusu kontrol edilir.
  const missingBuckets = buildReportPhaseBuckets(profile).filter(
    (bucket) => !logsForBucket(logs, bucket).length
  );
  if (missingBuckets.length) {
    flags.push(vm.validityMissingPhase.replace("{{count}}", missingBuckets.length));
  }

  const targetHits = logs.filter((t) => t.isTarget && t.responded && t.reactionTime > 0);
  const tooFast = targetHits.filter((t) => t.reactionTime < 150).length;
  if (targetHits.length && tooFast / targetHits.length > 0.05) {
    flags.push(vm.validityTooFast);
  }

  const avgInterval =
    profile.phases?.length > 0
      ? profile.phases.reduce((s, p) => s + p.stimulus + p.gap, 0) / profile.phases.length
      : 1500;
  const expectedTrials = Math.round(profile.durationMs / avgInterval);
  if (metrics.totalTrials < expectedTrials * 0.6) {
    flags.push(vm.validityFewTrials);
  }

  if (metrics.omissionRate >= 40 && metrics.falseAlarmRate >= 25) {
    flags.push(vm.validityScattered);
  }

  if (metrics.correctHits + metrics.lateResponses === 0 && metrics.targets >= 15) {
    flags.push(vm.validityNoOnTimeHits);
  }
  if (metrics.hitRate < 15 && metrics.targets >= 15) {
    flags.push(vm.validityLowEngagement);
  }
  if (metrics.lateRate >= 30) {
    flags.push(vm.validityHighLate);
  }

  return flags;
}

export function computeSustainabilityIndex(logs, profile, age = null, pressTimeline = [], locale = "tr") {
  const sm = getStrings(locale).metrics;
  const { baseline, closing } = getBaselineAndClosingBuckets(profile, locale);
  if (!baseline || !closing) {
    return { delta: null, firstAvg: null, lastAvg: null, label: sm.insufficientData };
  }
  const late = profile.lateResponseMs;
  const scoreOf = (bucket) => {
    const list = logsForBucket(logs, bucket);
    if (!list.length) return null;
    const tl = timelineForBucket(pressTimeline, bucket);
    const m = computeReportDetailedMetrics(list, late, { pressTimeline: tl, age, locale }, age, profile);
    // overall null olabilir (T yok); A ağırlıklı vekil kullan
    if (m.overallScore != null && !Number.isNaN(Number(m.overallScore))) return m.overallScore;
    const sc = getScores(m);
    if (sc.attention == null) return null;
    return (
      (sc.attention ?? 0) * 0.3 +
      (sc.timing ?? 0) * 0.25 +
      (sc.impulsivity ?? 0) * 0.3 +
      (sc.hyperactivity ?? 0) * 0.15
    );
  };
  const firstAvg = scoreOf(baseline);
  const lastAvg = scoreOf(closing);
  if (firstAvg == null || lastAvg == null) {
    return { delta: null, firstAvg: null, lastAvg: null, label: sm.insufficientData };
  }
  const delta = lastAvg - firstAvg;
  let label;
  if (delta >= 5) label = sm.sustainWarmup;
  else if (delta >= -5) label = sm.sustainStable;
  else if (delta >= -15) label = sm.sustainMild;
  else label = sm.sustainMarked;
  return {
    delta: Math.round(delta),
    firstAvg: Math.round(firstAvg),
    lastAvg: Math.round(lastAvg),
    label
  };
}

export function computeVigilanceIndex(logs, profile, age = null, pressTimeline = []) {
  const s = computeSustainabilityIndex(logs, profile, age, pressTimeline);
  return {
    deltaAttention: s.delta,
    deltaTiming: null,
    deltaRt: null,
    label: s.label,
    firstAvg: s.firstAvg,
    lastAvg: s.lastAvg
  };
}

export function formatDurationSeconds(ms) {
  return Math.round(ms / 1000);
}

export function formatRate(v) {
  return `%${Number(v).toFixed(1)}`;
}

export function getScores(m) {
  const roundOrNull = (v) => (v == null || Number.isNaN(Number(v)) ? null : Math.round(Number(v)));
  return {
    overall: roundOrNull(m.overallScore),
    attention: roundOrNull(m.attentionScore) ?? 0,
    timing: roundOrNull(m.speedScore),
    impulsivity: roundOrNull(m.impulseScore) ?? 0,
    hyperactivity: roundOrNull(m.consistencyScore) ?? 0
  };
}

export function getLevel(score) {
  if (score >= 85) return 1;
  if (score >= 70) return 2;
  if (score >= 55) return 3;
  if (score >= 40) return 4;
  return 5;
}

export function getLevelText(score, locale = "tr") {
  return getOverallRiskText(score, locale);
}

export function getAttentionIndexText(score) {
  return getAttentionLevelText(score);
}

export function getImpulsivityIndexText(score) {
  return getImpulsivityLevelText(score);
}

export function getScoreColor(score) {
  if (score == null || Number.isNaN(Number(score))) return "#64748b";
  const level = getLevel(score);
  if (level === 1) return "#0d9488";
  if (level === 2) return "#65a30d";
  if (level === 3) return "#f59e0b";
  return "#dc2626";
}

/** @deprecated Norm tablosu için reportNorms.normZScore kullanın */
export function pseudoZScore(score) {
  return Number(((score - 75) / 12).toFixed(2));
}

export function getGlobalIndexZScores(scores, profileKey) {
  const zOrNull = (score, indexKey) =>
    score == null || Number.isNaN(Number(score))
      ? null
      : normZScore(score, profileKey, "global", indexKey);
  return {
    attention: zOrNull(scores.attention, "attention"),
    timing: zOrNull(scores.timing, "timing"),
    impulsivity: zOrNull(scores.impulsivity, "impulsivity"),
    hyperactivity: zOrNull(scores.hyperactivity, "hyperactivity")
  };
}

export function difficultySeverityLevel(score, z) {
  if (normLevelFromZ(z) < 4) return null;
  if (score < 30) return 4;
  if (score < 45) return 3;
  if (score < 55) return 2;
  return 1;
}

/** @deprecated difficultySeverityLevel kullanın */
export function severityLevel(score) {
  if (score >= 45) return 1;
  if (score >= 35) return 2;
  if (score >= 25) return 3;
  return 4;
}

export function getPhaseComment(sectionName, scores, locale = "tr", ctx = {}) {
  return buildPhaseComment(sectionName, scores, locale, ctx);
}

/** Ortak faz skoru — çeldirici analizi ve faz tablosu aynı kaynaktan. */
export function scoresForPhaseBucket(logs, profile, bucket, age = null, pressTimeline = [], locale = "tr") {
  if (!bucket) return null;
  const list = logsForBucket(logs, bucket);
  if (!list.length) return null;
  const late = profile.lateResponseMs;
  const tl = timelineForBucket(pressTimeline, bucket);
  return getScores(computeReportDetailedMetrics(list, late, { pressTimeline: tl, age, locale }, age, profile));
}

export function getBehaviorRates(behaviors) {
  if (!behaviors?.totalTrials) {
    return {
      hitRate: 0,
      omissionRate: 0,
      lateRate: 0,
      falseAlarmRate: 0,
      multiPressRate: 0,
      correctRejectRate: 0
    };
  }
  const { hits, omissions, late, falseAlarms, correctRejects, multiPress, targets, nonTargets, totalTrials } =
    behaviors;
  return {
    hitRate: targets ? (hits / targets) * 100 : 0,
    omissionRate: targets ? (omissions / targets) * 100 : 0,
    lateRate: targets ? (late / targets) * 100 : 0,
    falseAlarmRate: nonTargets ? (falseAlarms / nonTargets) * 100 : 0,
    multiPressRate: (multiPress / totalTrials) * 100,
    correctRejectRate: nonTargets ? (correctRejects / nonTargets) * 100 : 0
  };
}

/** 8 faz × davranış türleri tablosu. */
export function getReportPhaseBehaviorTable(logs, profile, age = null, pressTimeline = [], locale = "tr") {
  const late = profile.lateResponseMs;
  const buckets = buildReportPhaseBuckets(profile, locale);
  const baseline = scoresForPhaseBucket(
    logs,
    profile,
    buckets.find((b) => b.kind === "temel"),
    age,
    pressTimeline,
    locale
  );
  return buckets.map((bucket) => {
    const list = logsForBucket(logs, bucket);
    const behaviors = countTrialBehaviors(list, late);
    const rates = getBehaviorRates(behaviors);
    const tl = timelineForBucket(pressTimeline, bucket);
    const m = computeReportDetailedMetrics(list, late, { pressTimeline: tl, age, locale }, age, profile);
    const sc = getScores(m);
    return {
      label: bucket.label,
      axisLabel: bucket.axisLabel,
      kind: bucket.kind,
      behaviors,
      rates,
      attention: sc.attention,
      timing: sc.timing,
      impulsivity: sc.impulsivity,
      hyperactivity: sc.hyperactivity,
      comment: getPhaseComment(bucket.label, sc, locale, { baseline, kind: bucket.kind })
    };
  });
}

export function buildNarrativeComment(scores, zGlobal) {
  const lines = [];
  if (scores.attention >= 70) {
    lines.push("Dikkat performansı genel olarak yeterlidir (ihmal düşük).");
  } else if (scores.attention >= 60) {
    lines.push("Dikkat performansı orta düzeydedir (ihmal artmış olabilir).");
  } else {
    lines.push("Dikkat alanında belirgin ihmal (kaçırma) gözlenmiştir.");
  }
  if (scores.timing < 70 || zGlobal.timing < -1) {
    lines.push("Zamanlama alanında geç tepki, acele yanıt veya yavaşlama gözlenmiştir.");
  } else {
    lines.push("Zamanlama performansı kabul edilebilir düzeydedir.");
  }
  if (scores.impulsivity >= 75) {
    lines.push("Dürtüsellik (commission / hedef dışı ilk tepki) belirgin değildir.");
  } else if (scores.impulsivity >= 60) {
    lines.push("Hafif dürtüsellik (commission) göstergeleri izlenmiştir.");
  } else {
    lines.push("Dürtüsellik alanında belirgin commission hataları gözlenmiştir.");
  }
  if (scores.hyperactivity >= 75) {
    lines.push("Motor hiperaktivite (mükerrer veya yönerge dışı basış) belirgin değildir.");
  } else if (scores.hyperactivity >= 60) {
    lines.push("Hafif motor hiperaktivite göstergeleri izlenmiştir.");
  } else {
    lines.push("Motor hiperaktivite: mükerrer basış veya yönerge dışı tuş kullanımı dikkat çekmektedir.");
  }
  return lines.join(" ");
}

export function buildMoxoSummary(scores, metrics, profile, vigilance) {
  const z = getGlobalIndexZScores(scores, profile.key ?? "adult");
  const weakest = [
    { key: "A", label: "Dikkat", score: scores.attention, z: z.attention },
    { key: "T", label: "Zamanlama", score: scores.timing, z: z.timing },
    { key: "I", label: "Dürtüsellik", score: scores.impulsivity, z: z.impulsivity },
    { key: "H", label: "Hiper-reaktivite", score: scores.hyperactivity, z: z.hyperactivity }
  ].sort((a, b) => a.z - b.z)[0];

  const narrative = buildNarrativeComment(scores, z);
  const genelCalc = `Genel Skor = ${scores.attention}×0.30 + ${scores.timing}×0.25 + ${scores.impulsivity}×0.30 + ${scores.hyperactivity}×0.15 = ${scores.overall}`;

  return [
    `MOXO Özeti (FocusPro): A: ${scores.attention}, T: ${scores.timing}, I: ${scores.impulsivity}, H: ${scores.hyperactivity}. ${genelCalc}. ${getOverallRiskText(scores.overall)}.`,
    narrative,
    `En düşük performans alanı: ${weakest.label} (skor ${weakest.score}).`,
    `Sürdürülebilir performans (ilk 2 / son 2 blok): ${vigilance.label}${vigilance.firstAvg != null ? ` (başlangıç ${vigilance.firstAvg}, bitiş ${vigilance.lastAvg})` : ""}.`,
    metrics.flags.length ? `Ek bulgular: ${metrics.flags.join("; ")}.` : "",
    "Sonuçlar yalnızca nitelikli profesyonel değerlendirme için ön bilgi sağlar."
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** MOXO tarzı rapor faz anahtarı */
export function reportPhaseKey(sectionName) {
  const s = (sectionName || "").toLowerCase();
  if (s.includes("sessiz + sesli") || s.includes("sesli gif")) return "kombine2";
  if (s.includes("sessiz gif")) return "gorsel2";
  if (s.includes("sadece ses")) return "isitsel2";
  if (/1[2-5]\s*dk|11–12|12–13|13–14|14–15/.test(s) || s.includes("11-12") || s.includes("12-13")) {
    return "temel2";
  }
  if (/0–1|1–2|2–3|0-1|1-2|2-3/.test(s) && !s.includes("gif") && !s.includes("ses")) return "temel1";
  return "other";
}

export const CHART_PHASE_LABELS = [
  { key: "temel1", label: "Temel - 1 (Baz)" },
  { key: "gorsel2", label: "Görsel - 2" },
  { key: "isitsel2", label: "İşitsel - 2" },
  { key: "kombine2", label: "Kombine - 2" }
];

export const FULL_PHASE_LEGEND = [
  ["Temel - 1 (Baz)", "Temel bölüm — hedef odaklı sürekli performans"],
  ["Görsel - 2", "Büyük görsel dikkat dağıtıcılar (sessiz gif)"],
  ["İşitsel - 2", "Büyük işitsel dikkat dağıtıcılar"],
  ["Kombine - 2", "Büyük birleşik görsel + işitsel dikkat dağıtıcılar"],
  ["Temel - 2", "Sürekli performans — test kapanışı"]
];

export function getSectionSummaries(logs, profile, age = null, pressTimeline = [], locale = "tr") {
  const late = profile.lateResponseMs;
  const buckets = buildReportPhaseBuckets(profile, locale);
  const baseline = scoresForPhaseBucket(
    logs,
    profile,
    buckets.find((b) => b.kind === "temel"),
    age,
    pressTimeline,
    locale
  );
  return buckets.map((bucket) => {
    const list = logsForBucket(logs, bucket);
    if (!list.length) {
      return {
        section: bucket.label,
        shortLabel: bucket.label,
        axisLabel: bucket.axisLabel,
        kind: bucket.kind,
        totalTrials: 0,
        attentionScore: null,
        timingScore: null,
        impulsivityScore: null,
        hyperactivityScore: null,
        behaviors: null,
        rates: null,
        accuracy: null,
        omissionRate: null,
        falseAlarmRate: null,
        medianReaction: null,
        comment: "Bu bölümde deneme kaydı yok (veri eşleşmedi veya boş)."
      };
    }
    const tl = timelineForBucket(pressTimeline, bucket);
    const m = computeReportDetailedMetrics(list, late, { pressTimeline: tl, age, locale }, age, profile);
    const sc = getScores(m);
    const behaviors = countTrialBehaviors(list, late);
    const rates = getBehaviorRates(behaviors);
    return {
      section: bucket.label,
      shortLabel: bucket.label,
      axisLabel: bucket.axisLabel,
      kind: bucket.kind,
      totalTrials: m.totalTrials,
      attentionScore: sc.attention,
      timingScore: sc.timing,
      impulsivityScore: sc.impulsivity,
      hyperactivityScore: sc.hyperactivity,
      behaviors,
      rates,
      accuracy: m.accuracy,
      omissionRate: rates.omissionRate,
      falseAlarmRate: rates.falseAlarmRate,
      medianReaction: m.medianReaction,
      comment: getPhaseComment(bucket.label, sc, locale, { baseline, kind: bucket.kind })
    };
  });
}

export function getChartPhaseScores(logs, profile) {
  const buckets = Object.fromEntries(CHART_PHASE_LABELS.map((p) => [p.key, []]));
  for (const t of logs) {
    const key = reportPhaseKey(t.section);
    if (buckets[key]) buckets[key].push(t);
  }
  return CHART_PHASE_LABELS.map(({ key, label }) => {
    const slice = buckets[key];
    if (!slice.length) {
      return { label, attention: null, timing: null, impulsivity: null, hyperactivity: null };
    }
    const m = computeReportDetailedMetrics(slice, profile.lateResponseMs, null, null, profile);
    const sc = getScores(m);
    return {
      label,
      phaseKey: key,
      attention: sc.attention,
      timing: sc.timing,
      impulsivity: sc.impulsivity,
      hyperactivity: sc.hyperactivity
    };
  }).filter((row) => row.attention != null);
}

function distractorEffectCell(temelScore, celdiriciScore, locale = "tr") {
  if (temelScore == null || celdiriciScore == null) {
    return { text: "—", color: "#64748b" };
  }
  return distractorEffectBand(temelScore - celdiriciScore, locale, getEffectBandLabels);
}

function sustainabilityCell(logs, profile, age, pressTimeline, key, locale = "tr") {
  const S = getSustainCellLabels(locale);
  const buckets = buildReportPhaseBuckets(profile);
  const late = profile.lateResponseMs;
  const idxOf = (bucket) => {
    const list = logsForBucket(logs, bucket);
    if (!list.length) return null;
    const tl = timelineForBucket(pressTimeline, bucket);
    return getScores(computeReportDetailedMetrics(list, late, { pressTimeline: tl, age, locale }, age, profile))[key];
  };
  const first = buckets.slice(0, 2).map(idxOf).filter((v) => v != null);
  const last = buckets.slice(-2).map(idxOf).filter((v) => v != null);
  if (!first.length || !last.length) return { text: "—", color: "#64748b" };
  const firstAvg = first.reduce((a, b) => a + b, 0) / first.length;
  const lastAvg = last.reduce((a, b) => a + b, 0) / last.length;
  const delta = lastAvg - firstAvg;

  if (firstAvg < 25 && Math.abs(delta) > 30) {
    return { text: S.partialData, color: "#64748b" };
  }

  let text;
  if (delta >= 5) text = fillTemplate(S.warmup, { delta: Math.round(delta) });
  else if (delta >= -5) text = S.stable;
  else if (delta >= -15) text = fillTemplate(S.mildDrop, { delta: Math.round(delta) });
  else text = fillTemplate(S.markedDrop, { delta: Math.round(delta) });
  const color = delta < -15 ? "#dc2626" : delta < -5 ? "#f59e0b" : "#64748b";
  return { text, color };
}

/** Dört endeks × çeldirici özeti — faz kovalarıyla aynı ham veri. */
export function getDistractorSummaryMatrix(logs, profile, age = null, pressTimeline = [], locale = "tr") {
  const R = getDistractorMatrixLabels(locale);
  const buckets = buildReportPhaseBuckets(profile, locale);
  const byKind = (kind) => buckets.find((b) => b.kind === kind);
  const baseSc = scoresForPhaseBucket(logs, profile, byKind("temel"), age, pressTimeline, locale);
  const visSc = scoresForPhaseBucket(logs, profile, byKind("gorsel"), age, pressTimeline, locale);
  const audSc = scoresForPhaseBucket(logs, profile, byKind("isitsel"), age, pressTimeline, locale);
  const combSc = scoresForPhaseBucket(logs, profile, byKind("kombine"), age, pressTimeline, locale);

  const loadLogs = ["gorsel", "isitsel", "kombine"].flatMap((k) => {
    const b = byKind(k);
    return b ? logsForBucket(logs, b) : [];
  });
  const loadSc = loadLogs.length
    ? getScores(
        computeReportDetailedMetrics(
          loadLogs,
          profile.lateResponseMs,
          {
            pressTimeline: timelineForLogs(pressTimeline, loadLogs),
            age,
            locale
          },
          age,
          profile
        )
      )
    : null;

  const effect = (distSc, key) => distractorEffectCell(baseSc?.[key], distSc?.[key], locale);

  return [
    {
      name: R.sustainability,
      A: sustainabilityCell(logs, profile, age, pressTimeline, "attention", locale),
      T: sustainabilityCell(logs, profile, age, pressTimeline, "timing", locale),
      I: sustainabilityCell(logs, profile, age, pressTimeline, "impulsivity", locale),
      H: sustainabilityCell(logs, profile, age, pressTimeline, "hyperactivity", locale)
    },
    {
      name: R.visual,
      A: effect(visSc, "attention"),
      T: effect(visSc, "timing"),
      I: effect(visSc, "impulsivity"),
      H: effect(visSc, "hyperactivity")
    },
    {
      name: R.auditory,
      A: effect(audSc, "attention"),
      T: effect(audSc, "timing"),
      I: effect(audSc, "impulsivity"),
      H: effect(audSc, "hyperactivity")
    },
    {
      name: R.combined,
      A: effect(combSc, "attention"),
      T: effect(combSc, "timing"),
      I: effect(combSc, "impulsivity"),
      H: effect(combSc, "hyperactivity")
    },
    {
      name: R.load,
      A: effect(loadSc, "attention"),
      T: effect(loadSc, "timing"),
      I: effect(loadSc, "impulsivity"),
      H: effect(loadSc, "hyperactivity")
    }
  ];
}

export function buildProfessionalSummary(scores, metrics, profile, vigilance) {
  const risk = riskLabel(metrics);
  const betaText = metrics.beta != null ? `β ${metrics.beta.toFixed(2)}, ölçüt c ${metrics.criterionC.toFixed(2)}.` : `ölçüt c ${metrics.criterionC.toFixed(2)}.`;
  return [
    `Test ${metrics.totalTrials} deneme ile tamamlandı. Profil: ${profile.label}. Toplam süre yaklaşık ${formatDurationSeconds(profile.durationMs)} saniyedir.`,
    `Genel performans ${scores.overall}/100; A-Dikkat ${scores.attention}, T-Zamanlama ${scores.timing}, I-Dürtüsellik ${scores.impulsivity}, H-Hiper-reaktivite ${scores.hyperactivity}. Ön değerlendirme risk düzeyi: ${risk}.`,
    `Doğruluk %${metrics.accuracy}, hit ${formatRate(metrics.hitRate)}, commission (hedef dışı basış) ${formatRate(metrics.commissionRate)}, omission ${formatRate(metrics.omissionRate)}, perseveration ${formatRate(metrics.perseverationRate)}.`,
    `Sinyal tespit: d′ ${metrics.dPrime.toFixed(2)}, ${betaText}`,
    `Sürdürülebilir dikkat (vigilance): ${vigilance.label}.`,
    metrics.flags.length
      ? `Öne çıkan bulgular: ${metrics.flags.join("; ")}.`
      : "Belirgin klinik risk bayrağı oluşturan bir patern izlenmemiştir."
  ].join("\n\n");
}

export function buildSmartComment(scores, metrics, profile) {
  return [
    `Test ${metrics.totalTrials} deneme üzerinden tamamlandı. Genel doğruluk %${metrics.accuracy}, ortalama tepki ${metrics.avgReaction} ms, median ${metrics.medianReaction} ms, RT SS ${metrics.rtStd} ms.`,
    `Skorlar — Genel ${scores.overall}, Dikkat ${scores.attention}, Zamanlama ${scores.timing}, Dürtüsellik ${scores.impulsivity}, Hiper-reaktivite ${scores.hyperactivity}. Geç yanıt eşiği ${profile.lateResponseMs} ms.`,
    `d-prime ${metrics.dPrime.toFixed(2)}.`,
    metrics.flags.length ? `Bayraklar: ${metrics.flags.join("; ")}.` : "Belirgin risk bayrağı yok.",
    "Bu rapor tanı koymaz; yalnızca ön değerlendirme amaçlıdır."
  ].join(" ");
}

export const INDEX_DEFINITIONS = [
  [
    "A — Dikkat",
    "Hedef uyaranları fark etme ve kaçırmadan yanıt verebilme becerisi."
  ],
  [
    "T — Zamanlama",
    "Hedef uyaranlara verilen doğru yanıtların zamanlama tutarlılığını ve geç yanıt sıklığını değerlendirir."
  ],
  [
    "I — Dürtüsellik",
    "Hedef dışı uyaranlara verilen gereksiz ilk tepkileri engelleyebilme becerisi."
  ],
  [
    "H — Motor Yanıt Kontrolü",
    "Boş ekrana yapılan gereksiz basışları ve aynı uyaran sırasında tekrarlayan tuş basışlarını kontrol edebilme becerisi."
  ],
  ["Genel skor", "A×0.30 + T×0.25 + I×0.30 + H×0.15"]
];

export const SDT_DEFINITIONS = [
  ["d′ (d-prime)", "Hedef ile hedef dışını ayırt etme gücü"],
  ["Ölçüt c", "Yanıt yanlılığı (evet deme eğilimi)"],
  ["β (beta)", "Karar eşiği (d′/c; yorum için uzman gerekir)"],
  ["Commission", "Hedef dışı uyaranlara basma (false alarm)"],
  ["Perseveration", "Ardışık hedef dışı hatalar + çoklu basma eğilimi"]
];

export const NORM_LEVELS = [
  { level: 1, label: "İyi performans (Z ≥ 1.0)", color: "#0d9488" },
  { level: 2, label: "Standart performans (0 – 0.99)", color: "#86efac" },
  { level: 3, label: "Düşük performans (−1 – −0.01)", color: "#f59e0b" },
  { level: 4, label: "Performansta zorluk (Z < −1)", color: "#dc2626" },
  { level: 5, label: "Belirgin zorluk (Z < −2)", color: "#7f1d1d" }
];

export const SEVERITY_LEVELS = [
  { level: 4, label: "Çok Şiddetli", color: "#7f1d1d" },
  { level: 3, label: "Yüksek şiddet", color: "#dc2626" },
  { level: 2, label: "Orta Şiddetli", color: "#f87171" },
  { level: 1, label: "Düşük Şiddetli", color: "#fecaca" }
];

export function normPlacement(score) {
  return getLevel(score);
}

export function normPlacementFromZ(z) {
  return normLevelFromZ(z);
}
