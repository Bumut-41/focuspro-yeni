/**
 * Test kıstasları (Çocuk 13 dk, Yetişkin 15 dk, Ergen 15 dk).
 * stimulus = görünme süresi (ms), gap = boşluk (ms).
 * SOA (uyaran başlangıçları arası) = stimulus + gap.
 */

import {
  buildSilentGifWindow,
  buildSoloSoundWindow,
  buildSoundGifWindow,
  mergeGifEvents,
  mergeSoundEvents
} from "./distractorSchedule.js";
import {
  DISTRACTOR_GIF_SECTIONS_QA,
  DISTRACTOR_ONLY_QA,
  DISTRACTOR_SECTIONS_ONLY_QA,
  applyDistractorGifSectionsQa,
  applyDistractorOnlyQa,
  applyDistractorSectionsOnlyQa
} from "./testQaMode.js";
import { buildDecoyEvents } from "./distractors/decoys/schedule.js";
import { RAIN_GIF_KEYS } from "./constants.js";

/** Sessiz blokta yerleşen yağış GIF sayıları — kombine blok eksiği tamamlasın (eşitlik). */
function rainCountsOf(events) {
  const c = {};
  for (const ev of events) for (const it of ev.items) if (RAIN_GIF_KEYS.includes(it.key)) c[it.key] = (c[it.key] ?? 0) + 1;
  return c;
}

const MIN = 60_000;
const DISTRACTOR_RAMP_STEP_MS = 30_000;
const DISTRACTOR_RAMP_STIMULUS_DROP = 100;

/** Yetişkin pilot tempo (GPT / klinik öneri). */
const ADULT_TEMPO = {
  slow: { soa: 2000, display: 400 },
  medium: { soa: 1500, display: 300 },
  fast: { soa: 1100, display: 250 }
};

/** Çocuk — yetişkinden yumuşak ama eski uzun görünmeye göre bir tık zor. */
const CHILD_TEMPO = {
  slow: { soa: 2200, display: 550 },
  medium: { soa: 1800, display: 450 },
  fast: { soa: 1400, display: 350 }
};

/** Ergen — çocuk ile yetişkin arası. */
const TEEN_TEMPO = {
  slow: { soa: 2100, display: 480 },
  medium: { soa: 1600, display: 340 },
  fast: { soa: 1200, display: 270 }
};

/*
 * ── V6 TEMPO (aktif, 16.12.2026) ──────────────────────────────────────────────
 * Kaynak: klinik danışman (Enver Hoca) önerisi. Bölüm yapısı / süreler / çeldirici
 * zamanları V5 ile AYNI; yalnızca görünme + uyaranlar arası süre (SOA) değişti.
 * Ekran karesi (60 Hz = 16,7 ms) uyumu için 4 değer düzeltildi, SOA korunarak:
 *   yetişkin hızlı 180→183 (boşluk 770→767), ergen hızlı 220→217 (boşluk 830→833).
 * Geç yanıt eşikleri (yaş + tempo) V6 PUANLAMADA: src/metricsV6.js
 */
const ADULT_TEMPO_V6 = {
  slow: { soa: 1800, display: 350 },
  medium: { soa: 1300, display: 250 },
  fast: { soa: 950, display: 183 }
};
const TEEN_TEMPO_V6 = {
  slow: { soa: 1900, display: 400 },
  medium: { soa: 1400, display: 300 },
  fast: { soa: 1050, display: 217 }
};
const CHILD_6_9_TEMPO_V6 = {
  slow: { soa: 2200, display: 500 },
  medium: { soa: 1800, display: 400 },
  fast: { soa: 1400, display: 300 }
};
const CHILD_10_12_TEMPO_V6 = {
  slow: { soa: 2000, display: 450 },
  medium: { soa: 1600, display: 350 },
  fast: { soa: 1250, display: 250 }
};

/*
 * ── V6.1 (aktif, 21.12.2026) ─────────────────────────────────────────────────
 * Karar (Barış): V6'da şekiller çok kısa görünüyordu → YALNIZCA görünme süresi uzadı,
 * uyaranlar arası süre (SOA) V6 ile AYNI. Her grup kendi V6 öncesi (V5) görünme süresine
 * döndü (ergen kare uyumlu 483/333/267). Boş ekran = SOA − görünme.
 * Kare (60 Hz) uyumu: 50'nin katları ve 483/333/267 tam kareye denk gelir.
 */
const ADULT_TEMPO_V61 = {
  slow: { soa: 1800, display: 400 },
  medium: { soa: 1300, display: 300 },
  fast: { soa: 950, display: 250 }
};
const TEEN_TEMPO_V61 = {
  slow: { soa: 1900, display: 483 },
  medium: { soa: 1400, display: 333 },
  fast: { soa: 1050, display: 267 }
};
const CHILD_6_9_TEMPO_V61 = {
  slow: { soa: 2200, display: 550 },
  medium: { soa: 1800, display: 450 },
  fast: { soa: 1400, display: 350 }
};
const CHILD_10_12_TEMPO_V61 = {
  slow: { soa: 2000, display: 550 },
  medium: { soa: 1600, display: 450 },
  fast: { soa: 1250, display: 350 }
};

/* V6.2 (22.12.2026): görünme süresi bir tık daha uzun (~%15–20, 60 Hz kare katı).
 * SOA (simgeler arası süre) V6 / V6.1 ile AYNI. */
const ADULT_TEMPO_V62 = {
  slow: { soa: 1800, display: 467 },
  medium: { soa: 1300, display: 350 },
  fast: { soa: 950, display: 300 }
};
const TEEN_TEMPO_V62 = {
  slow: { soa: 1900, display: 567 },
  medium: { soa: 1400, display: 400 },
  fast: { soa: 1050, display: 317 }
};
const CHILD_6_9_TEMPO_V62 = {
  slow: { soa: 2200, display: 650 },
  medium: { soa: 1800, display: 533 },
  fast: { soa: 1400, display: 417 }
};
const CHILD_10_12_TEMPO_V62 = {
  slow: { soa: 2000, display: 650 },
  medium: { soa: 1600, display: 533 },
  fast: { soa: 1250, display: 417 }
};

/** Aktif test senaryosu (tempo) sürümü. Oturum metrics.scenarioVersion'a yazılır.
 *  v5 → PROFILES_V5 · v6 → PROFILES_V6 (16–21.12.2026) · v6.1 → PROFILES_V61 (21–22.12.2026)
 *  · v6.2 → PROFILES_V62 (aktif) */
export const ACTIVE_SCENARIO_VERSION = "v6.2";

/**
 * Kullanıcıya gösterilen tempo adı (21.12.2026 kararı: aktif tempoya "V6" denir).
 * Dahili etiketler ayrı kalır: v6.1 = aktif V6 · v6 = 16–21.12 ilk V6 (kısa görünme).
 */
export function scenarioDisplayName(scenarioVersion) {
  if (scenarioVersion === "v6.2") return "V6";
  if (scenarioVersion === "v6.1") return "V6 (21–22 Ara)";
  if (scenarioVersion === "v6") return "V6 (ilk, 16–21 Ara)";
  return "V5";
}

/** V6 ailesi (v6, v6.1): V6 puanlama eşikleri ve V6 paneli bunları kapsar. */
export function isV6Family(scenarioVersion) {
  return typeof scenarioVersion === "string" && scenarioVersion.startsWith("v6");
}

function phase(endMin, name, stimulus) {
  return {
    end: endMin * MIN,
    name,
    stimulus,
    gap: Math.round(stimulus * 0.45)
  };
}

/** SOA + görünme süresi ile faz (yetişkin inişli-çıkışlı tempo). */
function phaseTimed(endMin, name, { soa, display }) {
  return {
    end: endMin * MIN,
    name,
    stimulus: display,
    gap: Math.max(50, soa - display)
  };
}

/**
 * Her 3 dk blok: 0–60 sn yavaş → 60–120 sn orta → 120–180 sn hızlı.
 * Skorların 97–99’da yığılmasını azaltmak için kısa görünme + değişen tempo.
 */
function threeMinTempoBlock(startMin, sectionLabel, tempo) {
  return [
    phaseTimed(startMin + 1, `${sectionLabel} · 0–60 sn · yavaş`, tempo.slow),
    phaseTimed(startMin + 2, `${sectionLabel} · 60–120 sn · orta`, tempo.medium),
    phaseTimed(startMin + 3, `${sectionLabel} · 120–180 sn · hızlı`, tempo.fast)
  ];
}

/** 2 dk blok (çocuk ses / kapanış): yavaş → orta veya orta → hızlı */
function twoMinTempoBlock(startMin, sectionLabel, first, second, firstLabel, secondLabel) {
  return [
    phaseTimed(startMin + 1, `${sectionLabel} · 0–60 sn · ${firstLabel}`, first),
    phaseTimed(startMin + 2, `${sectionLabel} · 60–120 sn · ${secondLabel}`, second)
  ];
}

/*
 * Faz kurucuları — bölüm adları V5/V6'da AYNI (rapor / faz kovaları ada göre çalışır).
 */
function childPhasesFor(T) {
  return [
    ...threeMinTempoBlock(0, "Çocuk — 0–3 dk (temel)", T),
    ...threeMinTempoBlock(3, "Çocuk — 3–6 dk (sessiz gif)", T),
    ...twoMinTempoBlock(6, "Çocuk — 6–8 dk (sadece ses)", T.slow, T.medium, "yavaş", "orta"),
    ...threeMinTempoBlock(8, "Çocuk — 8–11 dk (sessiz + sesli gif)", T),
    ...twoMinTempoBlock(11, "Çocuk — 11–13 dk (kapanış)", T.medium, T.fast, "orta", "hızlı")
  ];
}

function teenPhasesFor(T) {
  return [
    ...threeMinTempoBlock(0, "Ergen — 0–3 dk (temel)", T),
    ...threeMinTempoBlock(3, "Ergen — 3–6 dk (sessiz gif)", T),
    ...threeMinTempoBlock(6, "Ergen — 6–9 dk (sadece ses)", T),
    ...threeMinTempoBlock(9, "Ergen — 9–12 dk (sessiz + sesli gif)", T),
    ...threeMinTempoBlock(12, "Ergen — 12–15 dk (kapanış)", T)
  ];
}

function adultPhasesFor(T) {
  return [
    ...threeMinTempoBlock(0, "Yetişkin — 0–3 dk (temel)", T),
    ...threeMinTempoBlock(3, "Yetişkin — 3–6 dk (sessiz gif)", T),
    ...threeMinTempoBlock(6, "Yetişkin — 6–9 dk (sadece ses)", T),
    ...threeMinTempoBlock(9, "Yetişkin — 9–12 dk (sessiz + sesli gif)", T),
    ...threeMinTempoBlock(12, "Yetişkin — 12–15 dk (kapanış)", T)
  ];
}

/**
 * Çeldirici bloğu: bölümün tanımlı başlangıç hızından başlar, her 30 sn −100 ms.
 * Sonraki bölüme geçince hız sıfırlanır (önceki bölümün son hızı devam etmez).
 */
function distractorRampPhases(startMin, endMin, baseName, sectionStartStimulus) {
  const startMs = startMin * MIN;
  const endMs = endMin * MIN;
  const phases = [];
  let step = 0;
  for (let t = startMs + DISTRACTOR_RAMP_STEP_MS; t <= endMs; t += DISTRACTOR_RAMP_STEP_MS) {
    const stimulus = sectionStartStimulus - step * DISTRACTOR_RAMP_STIMULUS_DROP;
    const segStartSec = step * 30;
    const segEndSec = (step + 1) * 30;
    phases.push({
      end: t,
      name: `${baseName} · ${segStartSec}–${segEndSec} sn`,
      stimulus,
      gap: Math.round(stimulus * 0.45)
    });
    step += 1;
  }
  return phases;
}

/** Çocuk — 13 dk; bölüm içinde yavaş→orta→hızlı (2 dk’lık bölümlerde çift tempo) — V5 tempo */
const childPhases = childPhasesFor(CHILD_TEMPO);

const childSilentGif = buildSilentGifWindow(3 * MIN, 6 * MIN);
const childGif = mergeGifEvents([
  childSilentGif,
  buildSoundGifWindow(8 * MIN, 11 * MIN, rainCountsOf(childSilentGif))
]);

const childSound = mergeSoundEvents([buildSoloSoundWindow(6 * MIN, 8 * MIN)]);

/** Hedef-benzeri simgeler: yalnızca GIF'li bloklar (sessiz gif + sesli/sessiz gif). */
const childDecoys = buildDecoyEvents(
  [
    { start: 3 * MIN, end: 6 * MIN },
    { start: 8 * MIN, end: 11 * MIN }
  ],
  childGif
);

/** Yetişkin — 15 dk: 5×3 dk; her 3 dk içinde yavaş → orta → hızlı — V5 tempo */
const adultPhases = adultPhasesFor(ADULT_TEMPO);

const adultSilentGif = buildSilentGifWindow(3 * MIN, 6 * MIN);
const adultGif = mergeGifEvents([
  adultSilentGif,
  buildSoundGifWindow(9 * MIN, 12 * MIN, rainCountsOf(adultSilentGif))
]);

const adultSound = mergeSoundEvents([buildSoloSoundWindow(6 * MIN, 9 * MIN)]);

const adultDecoys = buildDecoyEvents(
  [
    { start: 3 * MIN, end: 6 * MIN },
    { start: 9 * MIN, end: 12 * MIN }
  ],
  adultGif
);

/** Ergen — 15 dk: yetişkinle aynı yapı, biraz daha yumuşak tempo — V5 tempo */
const teenPhases = teenPhasesFor(TEEN_TEMPO);

const teenSilentGif = buildSilentGifWindow(3 * MIN, 6 * MIN);
const teenGif = mergeGifEvents([
  teenSilentGif,
  buildSoundGifWindow(9 * MIN, 12 * MIN, rainCountsOf(teenSilentGif))
]);

const teenSound = mergeSoundEvents([buildSoloSoundWindow(6 * MIN, 9 * MIN)]);

const teenDecoys = buildDecoyEvents(
  [
    { start: 3 * MIN, end: 6 * MIN },
    { start: 9 * MIN, end: 12 * MIN }
  ],
  teenGif
);

/** V5 tempo (16.12.2026 öncesi testler). Eski oturumların raporu bununla açılır. */
export const PROFILES_V5 = {
  child: {
    key: "child",
    label: "Çocuk (6–12)",
    durationMs: 13 * MIN,
    lateResponseMs: 1000,
    targetProbability: 0.38,
    maxTargetStreak: 2,
    phases: childPhases,
    gifEvents: childGif,
    soundEvents: childSound,
    decoyEvents: childDecoys
  },
  teen: {
    key: "teen",
    label: "Ergen (13–17)",
    durationMs: 15 * MIN,
    lateResponseMs: 900,
    targetProbability: 0.35,
    maxTargetStreak: 2,
    phases: teenPhases,
    gifEvents: teenGif,
    soundEvents: teenSound,
    decoyEvents: teenDecoys
  },
  adult: {
    key: "adult",
    label: "Yetişkin (18+)",
    durationMs: 15 * MIN,
    lateResponseMs: 800,
    // Daha seyrek hedef + peş peşe sınır (useAttentionTest) → alışma / 99 skor yığılması azalır
    targetProbability: 0.32,
    maxTargetStreak: 2,
    phases: adultPhases,
    gifEvents: adultGif,
    soundEvents: adultSound,
    decoyEvents: adultDecoys
  }
};
for (const p of Object.values(PROFILES_V5)) p.scenarioVersion = "v5";

/**
 * V6 tempo — AKTİF. Bölüm yapısı, çeldirici / simge / yağış zamanları V5 ile aynı nesneler.
 * Çocuk iki yaş bandına ayrıldı; ikisinin de `key`i "child" (onay, filtre, norm, etiket
 * mantığı kategori üzerinden çalışmaya devam eder) — bant `variantKey`de.
 */
export const PROFILES_V6 = {
  child_6_9: {
    ...PROFILES_V5.child,
    variantKey: "child_6_9",
    label: "Çocuk (6–9)",
    phases: childPhasesFor(CHILD_6_9_TEMPO_V6),
    scenarioVersion: "v6"
  },
  child_10_12: {
    ...PROFILES_V5.child,
    variantKey: "child_10_12",
    label: "Çocuk (10–12)",
    phases: childPhasesFor(CHILD_10_12_TEMPO_V6),
    scenarioVersion: "v6"
  },
  teen: {
    ...PROFILES_V5.teen,
    variantKey: "teen",
    phases: teenPhasesFor(TEEN_TEMPO_V6),
    scenarioVersion: "v6"
  },
  adult: {
    ...PROFILES_V5.adult,
    variantKey: "adult",
    phases: adultPhasesFor(ADULT_TEMPO_V6),
    scenarioVersion: "v6"
  }
};

/** V6.1 — aktif. V6 ile aynı yapı ve SOA; görünme süresi uzun (yukarıdaki tablolar). */
export const PROFILES_V61 = {
  child_6_9: {
    ...PROFILES_V6.child_6_9,
    phases: childPhasesFor(CHILD_6_9_TEMPO_V61),
    scenarioVersion: "v6.1"
  },
  child_10_12: {
    ...PROFILES_V6.child_10_12,
    phases: childPhasesFor(CHILD_10_12_TEMPO_V61),
    scenarioVersion: "v6.1"
  },
  teen: { ...PROFILES_V6.teen, phases: teenPhasesFor(TEEN_TEMPO_V61), scenarioVersion: "v6.1" },
  adult: { ...PROFILES_V6.adult, phases: adultPhasesFor(ADULT_TEMPO_V61), scenarioVersion: "v6.1" }
};

/** V6.2 — aktif. V6.1 ile aynı yapı ve SOA; görünme süresi bir tık daha uzun. */
export const PROFILES_V62 = {
  child_6_9: { ...PROFILES_V61.child_6_9, phases: childPhasesFor(CHILD_6_9_TEMPO_V62), scenarioVersion: "v6.2" },
  child_10_12: { ...PROFILES_V61.child_10_12, phases: childPhasesFor(CHILD_10_12_TEMPO_V62), scenarioVersion: "v6.2" },
  teen: { ...PROFILES_V61.teen, phases: teenPhasesFor(TEEN_TEMPO_V62), scenarioVersion: "v6.2" },
  adult: { ...PROFILES_V61.adult, phases: adultPhasesFor(ADULT_TEMPO_V62), scenarioVersion: "v6.2" }
};

/** Çocuk bandı (V6): 6–9 → child_6_9, 10–12 (ve yaş bilinmiyorsa) → child_10_12. */
export function childBandFromAge(age) {
  const n = Number(age);
  if (Number.isFinite(n) && n <= 9) return "child_6_9";
  return "child_10_12";
}

/** Kategori anahtarları (child / teen / adult) — aktif senaryo, çocuk varsayılan bandı 10–12. */
export const PROFILES = {
  child: PROFILES_V62.child_10_12,
  teen: PROFILES_V62.teen,
  adult: PROFILES_V62.adult
};

/** Kontrol betikleri için tüm aktif varyantlar. */
export const ACTIVE_PROFILE_VARIANTS = PROFILES_V62;

export function ageFromBirthDate(isoDate) {
  if (!isoDate) return null;
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const t = new Date();
  let a = t.getFullYear() - d.getFullYear();
  const m = t.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && t.getDate() < d.getDate())) a -= 1;
  return a;
}

export function profileKeyFromAge(age) {
  const n = Number(age);
  if (!Number.isFinite(n)) return "adult";
  if (n >= 6 && n <= 12) return "child";
  if (n >= 13 && n <= 17) return "teen";
  return "adult";
}

/**
 * @param {string} key  child | teen | adult
 * @param {{ age?: number|null, scenario?: "v5"|"v6"|"v6.1"|"v6.2" }} [opts]
 *   scenario verilmezse AKTİF (v6.2). Çocukta bant yaşa göre seçilir.
 */
export function getProfile(key, opts = {}) {
  const scenario = opts.scenario ?? ACTIVE_SCENARIO_VERSION;
  let base;
  const table = scenario === "v6" ? PROFILES_V6 : scenario === "v6.1" ? PROFILES_V61 : PROFILES_V62;
  if (scenario === "v5") base = PROFILES_V5[key] ?? PROFILES_V5.adult;
  else if (key === "child") base = table[childBandFromAge(opts.age)];
  else base = table[key] ?? table.adult;
  if (DISTRACTOR_ONLY_QA) return applyDistractorOnlyQa(base);
  if (DISTRACTOR_GIF_SECTIONS_QA) return applyDistractorGifSectionsQa(base);
  if (DISTRACTOR_SECTIONS_ONLY_QA) return applyDistractorSectionsOnlyQa(base);
  return base;
}

/**
 * Kayıtlı oturumun gerçekte çalıştığı profil (rapor / yeniden hesaplama için).
 * metrics.scenarioVersion yoksa oturum V6 öncesidir → V5 tempo.
 */
export function getProfileForSession(session) {
  const s = session ?? {};
  const scenario = s.metrics?.scenarioVersion ?? s.scenario_version ?? "v5";
  return getProfile(s.profile_key ?? s.profileKey ?? "adult", {
    scenario,
    age: s.participant_age ?? s.age ?? null
  });
}

/** 30 sn deneme; sonuç kaydedilmez. Süre notasyonu: 0.5 = 5. sn, 0.11 = 11. sn … */
export const PRACTICE_DURATION_MS = 30_000;

const PRACTICE_MS = {
  silentStart: 5_000,
  soundStart: 11_000,
  combinedStart: 18_000,
  closingStart: 26_000,
  end: PRACTICE_DURATION_MS
};

function practicePhase(endMs, name, stimulus) {
  return {
    end: endMs,
    name,
    stimulus,
    gap: Math.round(stimulus * 0.45)
  };
}

/** Yetişkin / ergen deneme — yeni tempo oranlarına yakın (kısa görünme). */
const PRACTICE_ADULT_TEEN_PHASES = [
  { end: 5_000, name: "Deneme — çeldirici yok", stimulus: 400, gap: 1600 },
  { end: 11_000, name: "Deneme — sessiz gif", stimulus: 300, gap: 1200 },
  { end: 18_000, name: "Deneme — sadece ses", stimulus: 300, gap: 1200 },
  { end: 26_000, name: "Deneme — kombine", stimulus: 250, gap: 850 },
  { end: PRACTICE_DURATION_MS, name: "Deneme — çeldirici yok", stimulus: 300, gap: 1200 }
];

/** Çocuk deneme — yeni tempo oranlarına yakın. */
const PRACTICE_CHILD_PHASES = [
  { end: 5_000, name: "Deneme — çeldirici yok", stimulus: 550, gap: 1650 },
  { end: 11_000, name: "Deneme — sessiz gif", stimulus: 450, gap: 1350 },
  { end: 18_000, name: "Deneme — sadece ses", stimulus: 450, gap: 1350 },
  { end: 26_000, name: "Deneme — kombine", stimulus: 350, gap: 1050 },
  { end: PRACTICE_DURATION_MS, name: "Deneme — çeldirici yok", stimulus: 450, gap: 1350 }
];

const PRACTICE_GIF = mergeGifEvents([
  buildSilentGifWindow(PRACTICE_MS.silentStart, PRACTICE_MS.soundStart),
  buildSoundGifWindow(PRACTICE_MS.combinedStart, PRACTICE_MS.closingStart)
]);

const PRACTICE_SOUND = mergeSoundEvents([
  buildSoloSoundWindow(PRACTICE_MS.soundStart, PRACTICE_MS.combinedStart)
]);

/** Profilin kendi yavaş / orta / hızlı temposu (ilk 3 dk bloğundan). */
function tempoOfProfile(profile) {
  const pick = (re) => profile.phases.find((ph) => re.test(ph.name));
  const slow = pick(/yavaş/);
  const medium = pick(/orta/);
  const fast = pick(/hızlı/);
  if (!slow || !medium || !fast) return null;
  const t = (ph) => ({ stimulus: ph.stimulus, gap: ph.gap });
  return { slow: t(slow), medium: t(medium), fast: t(fast) };
}

/** V6: pratik, kişinin kendi V6 temposuyla (aynı bölüm sırası / çeldiriciler). */
function practicePhasesFromTempo(T) {
  return [
    { end: 5_000, name: "Deneme — çeldirici yok", ...T.slow },
    { end: 11_000, name: "Deneme — sessiz gif", ...T.medium },
    { end: 18_000, name: "Deneme — sadece ses", ...T.medium },
    { end: 26_000, name: "Deneme — kombine", ...T.fast },
    { end: PRACTICE_DURATION_MS, name: "Deneme — çeldirici yok", ...T.medium }
  ];
}

export function getPracticeProfile(profile) {
  const v6Tempo = isV6Family(profile.scenarioVersion) ? tempoOfProfile(profile) : null;
  const phases = v6Tempo
    ? practicePhasesFromTempo(v6Tempo)
    : profile.key === "child"
      ? PRACTICE_CHILD_PHASES
      : PRACTICE_ADULT_TEEN_PHASES;
  return {
    ...profile,
    isPractice: true,
    durationMs: PRACTICE_DURATION_MS,
    phases,
    gifEvents: PRACTICE_GIF,
    soundEvents: PRACTICE_SOUND,
    // Pratikte hedef-benzeri simge yok (karar: pratik şimdilik değişmesin)
    decoyEvents: []
  };
}

export {
  DISTRACTOR_GIF_SECTIONS_QA,
  DISTRACTOR_ONLY_QA,
  DISTRACTOR_SECTIONS_ONLY_QA
} from "./testQaMode.js";
