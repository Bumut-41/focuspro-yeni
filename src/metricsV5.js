/**
 * FocusProLab skorlama V5 — DENEYSEL / PİLOT.
 *
 * V4 motorunu ve kayıtlı sonuçları değiştirmez.
 * Kullanıcıya giden rapor hâlâ V4 (`ACTIVE_REPORT_SCORING_VERSION`).
 *
 * Pilot odaklar:
 * - T: yetişkinde tempo bazlı geç eşik (yavaş 700 / orta 650 / hızlı 600)
 * - A: hedef yakalama + sürdürülmüş + hızlı tempo (ağırlıklar exploratory)
 * - H: boş ekran / çoklu basış ayrı alt puanlar (ağırlıklar exploratory)
 * - I: V4 ile aynı (yanlış alarm); geç yeniden sınıflandırma I'yı etkilemez
 */

import { OVERALL_WEIGHTS, countHyperMotorStats, countTrialBehaviors } from "./metrics.js";
import {
  V3_STABILITY_K_EXPLORATORY,
  V3_T_WEIGHT_LATE,
  V3_T_WEIGHT_STABILITY,
  ageBandKey,
  ageBandLabelTr,
  computeTimingComponentsV3
} from "./metricsV3.js";
import { computeMetricsV4 } from "./metricsV4.js";
import { referenceRtMs } from "./metrics.js";

/** @typedef {"slow"|"medium"|"fast"|null} TempoKey */

/** Yetişkin tempo bazlı geç eşikler (ms) — pilot, sabitlenmedi. */
export const V5_ADULT_TEMPO_LATE_MS = Object.freeze({
  slow: 700,
  medium: 650,
  fast: 600
});

/** A bileşen ağırlıkları — pilot, sabitlenmedi. */
export const V5_A_WEIGHTS = Object.freeze({
  capture: 0.65,
  sustained: 0.2,
  fastTempo: 0.15
});

/** H bileşen ağırlıkları — pilot, sabitlenmedi. */
export const V5_H_WEIGHTS = Object.freeze({
  idle: 0.6,
  multi: 0.4
});

/**
 * H alt puan ölçekleme — exploratory (sabitlenmedi).
 * idle: deneme başına boş basış + boş-hata deneme oranı
 * multi: çoklu-hata deneme oranı + deneme başına ekstra basış yoğunluğu
 */
export const V5_H_SCALE = Object.freeze({
  idlePerTrial: 40,
  idleTrialRate: 80,
  multiTrialRate: 70,
  multiDensity: 35
});

function clamp(x, a = 0, b = 100) {
  return Math.max(a, Math.min(b, x));
}
function safeDiv(n, d) {
  return !d ? 0 : n / d;
}

/**
 * Bölüm adından tempo anahtarı (kayıtlı log `section` alanı).
 * Örn. "Yetişkin — 0–3 dk (temel) · 0–60 sn · yavaş"
 */
export function inferTempoFromSection(section) {
  const s = String(section || "").toLocaleLowerCase("tr-TR");
  if (/yavaş|yavas|slow/.test(s)) return "slow";
  if (/orta|medium/.test(s)) return "medium";
  if (/hızlı|hizli|fast/.test(s)) return "fast";
  return null;
}

/**
 * onsetMs + profil fazlarından tempo (section yoksa yedek).
 */
export function inferTempoFromProfile(onsetMs, profile) {
  if (!profile?.phases?.length || onsetMs == null || !Number.isFinite(Number(onsetMs))) return null;
  const ms = Number(onsetMs);
  const ph = profile.phases.find((p) => ms < p.end) ?? profile.phases.at(-1);
  return inferTempoFromSection(ph?.name) ?? tempoFromStimulus(ph?.stimulus, profile.key);
}

function tempoFromStimulus(stimulus, profileKey) {
  const d = Number(stimulus);
  if (!Number.isFinite(d)) return null;
  const table =
    profileKey === "child"
      ? { slow: 550, medium: 450, fast: 350 }
      : profileKey === "teen"
        ? { slow: 480, medium: 340, fast: 270 }
        : { slow: 400, medium: 300, fast: 250 };
  const entries = Object.entries(table);
  let best = null;
  let bestDiff = Infinity;
  for (const [k, v] of entries) {
    const diff = Math.abs(d - v);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = k;
    }
  }
  return bestDiff <= 30 ? best : null;
}

export function resolveTrialTempo(trial, profile = null) {
  return (
    inferTempoFromSection(trial?.section) ||
    inferTempoFromProfile(trial?.onsetMs, profile) ||
    null
  );
}

/**
 * V5 geç eşiği: yetişkinde tempo bazlı; diğer profillerde V4 sabit eşik.
 * Tempo çözülemezse yetişkinde medium (650) yedek.
 */
export function v5LateMsForTrial(trial, profile, fallbackLateMs) {
  const base = Number(fallbackLateMs) || 800;
  const key = profile?.key || "adult";
  if (key !== "adult") return base;
  const tempo = resolveTrialTempo(trial, profile);
  if (tempo && V5_ADULT_TEMPO_LATE_MS[tempo] != null) return V5_ADULT_TEMPO_LATE_MS[tempo];
  return V5_ADULT_TEMPO_LATE_MS.medium;
}

/**
 * Deneme düzeyinde davranış — deneme başına geç eşiği.
 * Geç yanıt ihmal sayılmaz (yalnızca !responded → omission).
 */
export function countTrialBehaviorsV5(logs, lateMsForTrial) {
  const list = Array.isArray(logs) ? logs : [];
  const targets = list.filter((t) => t.isTarget);
  const nonT = list.filter((t) => !t.isTarget);
  let hits = 0;
  let late = 0;
  let omissions = 0;
  for (const t of targets) {
    if (!t.responded) {
      omissions += 1;
      continue;
    }
    const lateMs = lateMsForTrial(t);
    const rt = Number(t.reactionTime) || 0;
    if (rt > 0 && rt <= lateMs) hits += 1;
    else if (rt > lateMs) late += 1;
    else omissions += 1; // responded ama RT geçersiz → ihmal benzeri; nadir
  }
  const falseAlarms = nonT.filter((t) => t.responded).length;
  const correctRejects = nonT.filter((t) => !t.responded).length;
  const multiPress = list.filter((t) => (t.responseCount ?? 0) > 1).length;
  return {
    hits,
    omissions,
    late,
    falseAlarms,
    correctRejects,
    multiPress,
    targets: targets.length,
    nonTargets: nonT.length,
    totalTrials: list.length
  };
}

export function collectValidOnTimeRtsV5(logs, lateMsForTrial) {
  const onTimeRts = [];
  const rushUnder150 = [];
  for (const t of logs || []) {
    if (!t.isTarget || !t.responded) continue;
    const rt = Number(t.reactionTime);
    if (!(rt > 0)) continue;
    const lateMs = lateMsForTrial(t);
    if (rt > lateMs) continue;
    onTimeRts.push(rt);
    if (rt < 150) rushUnder150.push(rt);
  }
  return { onTimeRts, rushUnder150 };
}

/**
 * Ham hedef olaylarının V4 (sabit eşik) vs V5 (tempo eşik) sınıflandırması.
 */
export function classifyTargetEventsV4V5(logs, profile, v4LateMs, lateMsForTrial = null) {
  const lateFn = lateMsForTrial ?? ((t) => v5LateMsForTrial(t, profile, v4LateMs));
  const events = [];
  let flippedHitToLate = 0;
  let flippedLateToHit = 0;
  for (const t of logs || []) {
    if (!t.isTarget) continue;
    const rt = Number(t.reactionTime) || 0;
    const tempo = resolveTrialTempo(t, profile);
    const v5Late = lateFn(t);
    let v4Class = "omission";
    let v5Class = "omission";
    if (t.responded && rt > 0) {
      v4Class = rt <= v4LateMs ? "hit" : "late";
      v5Class = rt <= v5Late ? "hit" : "late";
    } else if (!t.responded) {
      v4Class = "omission";
      v5Class = "omission";
    }
    if (v4Class === "hit" && v5Class === "late") flippedHitToLate += 1;
    if (v4Class === "late" && v5Class === "hit") flippedLateToHit += 1;
    events.push({
      trialNumber: t.trialNumber ?? null,
      section: t.section ?? null,
      onsetMs: t.onsetMs ?? null,
      reactionTime: t.responded ? rt : null,
      tempo,
      v4LateMs,
      v5LateMs: v5Late,
      v4Class,
      v5Class,
      reclassified: v4Class !== v5Class,
      note:
        v4Class === v5Class
          ? null
          : v4Class === "hit" && v5Class === "late"
            ? "V5 daha sıkı eşik → zamanında→geç (T; A/I etkilenmez)"
            : v4Class === "late" && v5Class === "hit"
              ? "V5 daha gevşek eşik → geç→zamanında"
              : "sınıf değişti"
    });
  }
  return {
    events,
    flippedHitToLate,
    flippedLateToHit,
    reclassifiedN: flippedHitToLate + flippedLateToHit
  };
}

function omissionRate(trials) {
  const targets = trials.filter((t) => t.isTarget);
  if (!targets.length) return null;
  const om = targets.filter((t) => !t.responded).length;
  return safeDiv(om, targets.length);
}

/**
 * A V5: yakalama (genel ihmal) + sürdürülmüş (ikinci yarı aşırı ihmal) + hızlı tempo (fast aşırı ihmal).
 * Aynı ihmal mutlak olarak her bileşende tekrar cezalandırılmaz: sustained/fast yalnızca
 * genel oranın üzerindeki fazlalık (excess) ile düşer.
 */
export function computeAttentionComponentsV5(logs) {
  const list = Array.isArray(logs) ? logs : [];
  const targets = list.filter((t) => t.isTarget);
  const empty = {
    score: 0,
    capture: 0,
    sustained: 100,
    fastTempo: 100,
    overallOmissionRate: null,
    earlyOmissionRate: null,
    lateOmissionRate: null,
    fastOmissionRate: null,
    excessSustained: null,
    excessFast: null,
    weights: { ...V5_A_WEIGHTS },
    weightsLocked: false
  };
  if (!targets.length) return empty;

  const overallOm = omissionRate(list);
  const capture = clamp(100 - (overallOm ?? 0) * 100);

  // Zaman yarıları: onsetMs varsa ona göre, yoksa hedef sırası
  const withOnset = targets.filter((t) => t.onsetMs != null && Number.isFinite(Number(t.onsetMs)));
  let early = [];
  let lateHalf = [];
  if (withOnset.length >= 4) {
    const mid =
      (Math.min(...withOnset.map((t) => Number(t.onsetMs))) +
        Math.max(...withOnset.map((t) => Number(t.onsetMs)))) /
      2;
    early = list.filter((t) => t.isTarget && Number(t.onsetMs) < mid);
    lateHalf = list.filter((t) => t.isTarget && Number(t.onsetMs) >= mid);
  } else {
    const midIdx = Math.floor(targets.length / 2);
    early = targets.slice(0, midIdx);
    lateHalf = targets.slice(midIdx);
  }

  const earlyOmRate = early.length
    ? safeDiv(early.filter((t) => !t.responded).length, early.length)
    : overallOm;
  const lateOmRate = lateHalf.length
    ? safeDiv(lateHalf.filter((t) => !t.responded).length, lateHalf.length)
    : overallOm;

  const excessSustained = Math.max(0, (lateOmRate ?? 0) - (earlyOmRate ?? 0));
  const sustained = clamp(100 - excessSustained * 100);

  const fastTrials = list.filter((t) => t.isTarget && resolveTrialTempo(t) === "fast");
  const fastOmRate = fastTrials.length
    ? safeDiv(fastTrials.filter((t) => !t.responded).length, fastTrials.length)
    : null;
  const excessFast =
    fastOmRate == null ? 0 : Math.max(0, fastOmRate - (overallOm ?? 0));
  const fastTempo = fastOmRate == null ? 100 : clamp(100 - excessFast * 100);

  const score = clamp(
    capture * V5_A_WEIGHTS.capture +
      sustained * V5_A_WEIGHTS.sustained +
      fastTempo * V5_A_WEIGHTS.fastTempo
  );

  return {
    score: Math.round(score),
    capture: Math.round(capture),
    sustained: Math.round(sustained),
    fastTempo: Math.round(fastTempo),
    overallOmissionRate: overallOm == null ? null : Number((overallOm * 100).toFixed(1)),
    earlyOmissionRate: earlyOmRate == null ? null : Number((earlyOmRate * 100).toFixed(1)),
    lateOmissionRate: lateOmRate == null ? null : Number((lateOmRate * 100).toFixed(1)),
    fastOmissionRate: fastOmRate == null ? null : Number((fastOmRate * 100).toFixed(1)),
    excessSustained: Number((excessSustained * 100).toFixed(1)),
    excessFast: Number((excessFast * 100).toFixed(1)),
    fastTargetN: fastTrials.length,
    weights: { ...V5_A_WEIGHTS },
    weightsLocked: false
  };
}

/**
 * H V5: boş ekran ve çoklu basış ayrı puanlanır; sonra 60/40 birleşir.
 * Bir bileşenin 100 olması diğerini maskelemez (ağırlıklı ortalama).
 */
export function computeHyperactivityComponentsV5(logs, pressTimeline = []) {
  const list = Array.isArray(logs) ? logs : [];
  const totalTrials = list.length || 1;
  const stats = countHyperMotorStats(list, pressTimeline);

  const idlePresses = stats.idlePresses;
  const multiPresses = stats.multiPresses;
  const multiTrials = stats.multiTrials;

  // Boş ekran: etkilenen deneme oranı yaklaşık — timeline'da trialNumber varsa unique trials
  let idleTrialCount = 0;
  if (pressTimeline?.length) {
    const idleTrials = new Set(
      pressTimeline.filter((p) => p.errorType === "idle").map((p) => p.trialNumber ?? p.onsetMs ?? p.atMs)
    );
    idleTrialCount = idleTrials.size;
  }

  const idleTrialRate = safeDiv(idleTrialCount, totalTrials);
  const idlePerTrial = safeDiv(idlePresses, totalTrials);
  const idleScore = clamp(
    100 - idlePerTrial * V5_H_SCALE.idlePerTrial - idleTrialRate * V5_H_SCALE.idleTrialRate
  );

  const multiTrialRate = safeDiv(multiTrials, totalTrials);
  const extraDensity = safeDiv(Math.max(0, multiPresses), totalTrials);
  const multiScore = clamp(
    100 - multiTrialRate * V5_H_SCALE.multiTrialRate - extraDensity * V5_H_SCALE.multiDensity
  );

  const score = clamp(idleScore * V5_H_WEIGHTS.idle + multiScore * V5_H_WEIGHTS.multi);

  return {
    score: Math.round(score),
    idleScore: Math.round(idleScore),
    multiScore: Math.round(multiScore),
    idlePresses,
    idleTrialCount,
    idleTrialRate: Number((idleTrialRate * 100).toFixed(1)),
    idlePerTrial: Number(idlePerTrial.toFixed(3)),
    multiPresses,
    multiTrials,
    multiTrialRate: Number((multiTrialRate * 100).toFixed(1)),
    multiDensity: Number(extraDensity.toFixed(3)),
    weights: { ...V5_H_WEIGHTS },
    scale: { ...V5_H_SCALE },
    weightsLocked: false,
    scaleLocked: false
  };
}

export function computeTimingComponentsV5(behaviors, onTimeRts, age = null) {
  // Aynı T formülü (0.55 stab + 0.45 geç); davranış sayıları V5 eşikleriyle gelir
  return computeTimingComponentsV3(behaviors, onTimeRts, age);
}

/**
 * @param {object[]} logs
 * @param {number} v4LateMs profil.lateResponseMs (V4 karşılaştırma / non-adult)
 * @param {object[]} [pressTimeline]
 * @param {number|null} [age]
 * @param {object|null} [profile] tempo çözümü için
 */
/**
 * @param {{ lateMsForTrial?: (trial) => number }} [opts]  V6: deneme başına geç eşiği
 *   (yaş + tempo). Verilmezse V5 eşiği. Geri kalan hesap V5 ile birebir aynı.
 */
export function computeMetricsV5(logs, v4LateMs, pressTimeline = [], age = null, profile = null, opts = {}) {
  const list = Array.isArray(logs) ? logs : [];
  if (!list.length) {
    return {
      totalTrials: 0,
      attentionScore: 0,
      speedScore: null,
      impulseScore: 0,
      consistencyScore: 0,
      overallScore: null,
      timingUnavailable: true,
      behaviors: null,
      version: "v5",
      experimental: true,
      attentionParts: null,
      hyperParts: null
    };
  }

  const lateFn = opts.lateMsForTrial ?? ((t) => v5LateMsForTrial(t, profile, v4LateMs));
  const behaviors = countTrialBehaviorsV5(list, lateFn);
  const v4Behaviors = countTrialBehaviors(list, v4LateMs);

  const attentionParts = computeAttentionComponentsV5(list);
  const hyperParts = computeHyperactivityComponentsV5(list, pressTimeline);

  const { onTimeRts, rushUnder150 } = collectValidOnTimeRtsV5(list, lateFn);
  const timingParts = computeTimingComponentsV5(behaviors, onTimeRts, age);

  // I: yanlış alarm — geç eşiğinden bağımsız (V4 ile aynı payda mantığı)
  const impulsivityRate = safeDiv(behaviors.falseAlarms, behaviors.nonTargets) * 100;
  let impulsivity = clamp(100 - impulsivityRate * 5);

  const totalResponses = behaviors.hits + behaviors.late + behaviors.falseAlarms;
  const engaged = totalResponses > 0 || hyperParts.idlePresses + hyperParts.multiPresses > 0;
  if (!engaged && behaviors.targets >= 5) {
    impulsivity = 0;
  }

  const attention = attentionParts.score;
  const hyperactivity = hyperParts.score;

  // A/I sabitlik denetimi: ihmaller V4 ile aynı olmalı; FA aynı olmalı
  const aInvariant = {
    omissionsV4: v4Behaviors.omissions,
    omissionsV5: behaviors.omissions,
    omissionsMatch: v4Behaviors.omissions === behaviors.omissions,
    falseAlarmsV4: v4Behaviors.falseAlarms,
    falseAlarmsV5: behaviors.falseAlarms,
    falseAlarmsMatch: v4Behaviors.falseAlarms === behaviors.falseAlarms,
    note: "Geç yeniden sınıflandırma ihmal/FA sayısını değiştirmez; A yakalama ve I bundan etkilenmez."
  };

  let overall = null;
  let overallUnavailable = Boolean(timingParts.unavailable);
  const targetDetections = behaviors.hits + behaviors.late;
  if (!timingParts.unavailable && timingParts.score != null) {
    overall = clamp(
      attention * OVERALL_WEIGHTS.attention +
        timingParts.score * OVERALL_WEIGHTS.timing +
        impulsivity * OVERALL_WEIGHTS.impulsivity +
        hyperactivity * OVERALL_WEIGHTS.hyperactivity
    );
    if (!engaged && behaviors.targets >= 5) overall = Math.min(overall, 25);
    else if (behaviors.targets > 0 && targetDetections === 0) overall = Math.min(overall, 35);
    else if (attentionParts.capture < 25) overall = Math.min(overall, 45);
    overall = Math.round(overall);
  }

  const classification = classifyTargetEventsV4V5(list, profile, v4LateMs, opts.lateMsForTrial ?? null);

  return {
    totalTrials: behaviors.totalTrials,
    accuracy: Math.round(
      safeDiv(behaviors.hits + behaviors.late, behaviors.targets) * 80 +
        safeDiv(behaviors.correctRejects, behaviors.nonTargets) * 20
    ),
    avgReaction: timingParts.meanRt ?? 0,
    medianReaction: timingParts.medianRt ?? 0,
    rtStd: timingParts.rtStd ?? 0,
    omissionRate: safeDiv(behaviors.omissions, behaviors.targets) * 100,
    falseAlarmRate: impulsivityRate,
    lateRate: safeDiv(behaviors.late, behaviors.targets) * 100,
    multiPressRate: hyperParts.multiTrialRate,
    multiPresses: hyperParts.multiPresses,
    extraPresses: hyperParts.multiPresses + hyperParts.idlePresses,
    idlePresses: hyperParts.idlePresses,
    attentionScore: attention,
    impulseScore: Math.round(impulsivity),
    speedScore: timingParts.unavailable ? null : timingParts.score,
    consistencyScore: hyperactivity,
    overallScore: overall,
    timingOnTimeHit: null,
    timingRtSpeed: null,
    timingLateResponse: timingParts.lateResponse,
    timingRtStability: timingParts.rtStability,
    timingUnavailable: Boolean(timingParts.unavailable),
    timingReason: timingParts.reason,
    overallUnavailable,
    medianRt: timingParts.medianRt,
    meanRt: timingParts.meanRt,
    cv: timingParts.cv,
    rushUnder150: rushUnder150.length,
    rtN: timingParts.rtN,
    rtNRaw: timingParts.rtNRaw,
    outliersRemoved: timingParts.outliersRemoved,
    ageBand: ageBandKey(age),
    ageBandLabel: ageBandLabelTr(age),
    ageReferenceRtMs: referenceRtMs(age),
    stabilityK: V3_STABILITY_K_EXPLORATORY,
    stabilityKValidated: false,
    rtSpeedScored: false,
    behaviors,
    v4Behaviors,
    attentionParts,
    hyperParts,
    aInvariant,
    classificationSummary: {
      flippedHitToLate: classification.flippedHitToLate,
      flippedLateToHit: classification.flippedLateToHit,
      reclassifiedN: classification.reclassifiedN,
      lateV4: v4Behaviors.late,
      lateV5: behaviors.late,
      hitsV4: v4Behaviors.hits,
      hitsV5: behaviors.hits
    },
    classificationEvents: classification.events,
    tempoLateMsAdult: { ...V5_ADULT_TEMPO_LATE_MS },
    tWeights: { stability: V3_T_WEIGHT_STABILITY, late: V3_T_WEIGHT_LATE },
    version: "v5",
    experimental: true,
    clinicalNorms: false,
    flags: [
      "V5 DENEYSEL: kullanıcı raporu / kayıtlı skor V4 kalır.",
      "V5 T: yetişkin tempo geç eşiği 700/650/600; çocuk/ergen V4 sabit eşik.",
      "V5 A: yakalama×0.65 + sürdürülmüş(fazlalık)×0.20 + hızlı tempo(fazlalık)×0.15 — ağırlıklar kilitli değil.",
      "V5 H: boş×0.60 + çoklu×0.40 — ölçekler kilitli değil.",
      "V5: klinik norm / tanı eşiği üretilmez."
    ]
  };
}

/** Yan yana paket (karşılaştırma paneli). */
export function packMetricsV5(v5) {
  return {
    attention: v5.attentionScore,
    timing: v5.speedScore,
    impulsivity: v5.impulseScore,
    hyperactivity: v5.consistencyScore,
    overall: v5.overallScore,
    timingUnavailable: v5.timingUnavailable,
    timingReason: v5.timingReason,
    timingRtStability: v5.timingRtStability,
    timingLateResponse: v5.timingLateResponse,
    medianRt: v5.medianRt,
    meanRt: v5.meanRt,
    rtStd: v5.rtStd,
    cv: v5.cv,
    rtN: v5.rtN,
    attentionParts: v5.attentionParts,
    hyperParts: v5.hyperParts,
    aInvariant: v5.aInvariant,
    classificationSummary: v5.classificationSummary,
    version: "v5",
    experimental: true
  };
}

export function computeV4V5Pair(logs, v4LateMs, pressTimeline = [], age = null, profile = null) {
  const v4m = computeMetricsV4(logs, v4LateMs, pressTimeline, age);
  const v5m = computeMetricsV5(logs, v4LateMs, pressTimeline, age, profile);
  return { v4: v4m, v5: v5m };
}
