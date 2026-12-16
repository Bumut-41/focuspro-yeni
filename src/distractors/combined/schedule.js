/**
 * Sessiz + sesli gif birlikte (kombine) — tamamen bağımsız modül.
 */

import { DISTRACTOR_GIF_KEYS, DISTRACTOR_SOUND_GIF_KEYS, RAIN_GIF_KEYS } from "../../constants.js";
import { activeItemsAt, pairViolatesPlacement } from "../../gifPlacementCore.js";
import { COMBINED_SOUND_STAGGER_MS, GIF_ON_SCREEN_MS } from "../../distractorTiming.js";
import { pickCombinedGif, pickCombinedStaticBesideMover } from "./pick.js";

const BASE_MOVER_KEYS = ["top", "kosan", "kedi"];
const STATIC_GIF_KEYS = DISTRACTOR_GIF_KEYS.filter((k) => !BASE_MOVER_KEYS.includes(k));
/** Hareketli slot sırası: top / yatay / yağış GIF'leri dönüşümlü (yağış = top gibi dikey düşen). */
const MOVER_ROTATION = [
  "top",
  RAIN_GIF_KEYS[0],
  "kosan",
  RAIN_GIF_KEYS[1],
  "top",
  RAIN_GIF_KEYS[2],
  "kedi",
  RAIN_GIF_KEYS[3],
  "top",
  RAIN_GIF_KEYS[4]
];
/** Her yağış GIF'i testte toplam 3 kez (silent/schedule.js RAIN_TOTAL_PER_KEY).
 *  rainCounts sessiz bloktaki sayılarla başlar → kombine yalnızca eksiği tamamlar. */
const RAIN_TOTAL_PER_KEY = 3;

/** Hareketli aday sırası. Rotasyondaki yağış yerine o an en az çıkmış (kotası dolmamış)
 *  yağış GIF'i gelir; eşitlikte sabit liste sırası → deterministik. */
function moverOrder(n, rainCounts) {
  const turn = Math.floor(n / 4) % MOVER_ROTATION.length;
  const rainQueue = RAIN_GIF_KEYS.filter((k) => (rainCounts[k] ?? 0) < RAIN_TOTAL_PER_KEY).sort(
    (a, b) => (rainCounts[a] ?? 0) - (rainCounts[b] ?? 0) || RAIN_GIF_KEYS.indexOf(a) - RAIN_GIF_KEYS.indexOf(b)
  );
  // Eksik yağış GIF'i varken önce o (eşitlik), sonra normal rotasyon.
  const seen = new Set();
  const out = [];
  if (rainQueue.length) {
    out.push(rainQueue[0]);
    seen.add(rainQueue[0]);
    rainQueue.shift();
  }
  for (let i = 0; i < MOVER_ROTATION.length; i++) {
    let k = MOVER_ROTATION[(turn + i) % MOVER_ROTATION.length];
    if (RAIN_GIF_KEYS.includes(k)) k = rainQueue.shift();
    if (k && !seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  }
  return out;
}
const SOUND_GIF_KEYS = DISTRACTOR_SOUND_GIF_KEYS;

function gifDuration(endMs, at) {
  return Math.min(GIF_ON_SCREEN_MS, endMs - at);
}

function hasSilentActive(events, at) {
  return activeItemsAt(events, at).some((x) => x.silent !== false);
}

function hasSoundGifActive(events, at) {
  return activeItemsAt(events, at).some((x) => x.silent === false);
}

function pickCombinedSound(events, tSound, durS, n, soundKeyRef, peerSilent) {
  if (hasSoundGifActive(events, tSound)) return null;
  const extra = peerSilent ? [peerSilent] : [];

  let it =
    pickCombinedStaticBesideMover(SOUND_GIF_KEYS, soundKeyRef, tSound, durS, n * 10 + 5000, events, extra, false) ??
    pickCombinedGif(SOUND_GIF_KEYS, soundKeyRef, tSound, durS, n * 10 + 5000, false, events, extra);

  if (it && peerSilent && pairViolatesPlacement(peerSilent, it)) {
    it =
      pickCombinedStaticBesideMover(
        SOUND_GIF_KEYS,
        { current: soundKeyRef.current + 2 },
        tSound,
        durS,
        n * 10 + 5001,
        events,
        [peerSilent],
        false
      ) ??
      pickCombinedGif(SOUND_GIF_KEYS, soundKeyRef, tSound, durS, n * 10 + 5002, false, events, [peerSilent]);
  }
  return it;
}

function pickCombinedWave(events, tSilent, tSound, dur, durS, n, silentKeyRef, soundKeyRef, endMs, rainCounts) {
  if (tSilent >= endMs || dur < 400) return { silentIt: null, soundIt: null };
  if (tSound >= endMs || durS < 400) return { silentIt: null, soundIt: null };

  const soundIt = pickCombinedSound(events, tSound, durS, n, soundKeyRef, null);
  if (!soundIt) return { silentIt: null, soundIt: null };

  let silentIt = null;
  const moverSlot = n % 4 === 0;

  if (moverSlot && !hasSilentActive(events, tSilent)) {
    for (const key of moverOrder(n, rainCounts)) {
      const candidate = pickCombinedGif([key], { current: 0 }, tSilent, dur, n * 10, true, events, [soundIt]);
      if (candidate && !pairViolatesPlacement(candidate, soundIt)) {
        silentIt = candidate;
        if (RAIN_GIF_KEYS.includes(key)) rainCounts[key] = (rainCounts[key] ?? 0) + 1;
        break;
      }
    }
  }

  if (!silentIt) {
    silentIt =
      pickCombinedStaticBesideMover(STATIC_GIF_KEYS, silentKeyRef, tSilent, dur, n * 10, events, [soundIt], true) ??
      pickCombinedGif(STATIC_GIF_KEYS, silentKeyRef, tSilent, dur, n * 10 + 1, true, events, [soundIt]);
  }

  if (silentIt && pairViolatesPlacement(silentIt, soundIt)) {
    silentIt =
      pickCombinedStaticBesideMover(
        STATIC_GIF_KEYS,
        { current: silentKeyRef.current + 2 },
        tSilent,
        dur,
        n * 10 + 3,
        events,
        [soundIt],
        true
      ) ??
      pickCombinedGif(STATIC_GIF_KEYS, silentKeyRef, tSilent, dur, n * 10 + 4, true, events, [soundIt]);
  }

  if (!silentIt) return { silentIt: null, soundIt };
  return { silentIt, soundIt };
}

/**
 * @param {Record<string, number>} priorRainCounts  sessiz blokta yerleşen yağış GIF sayıları
 *   (eşitlik için; verilmezse kombine blok kendi başına 3'er hedefler).
 */
export function buildSoundGifWindow(startMs, endMs, priorRainCounts = {}) {
  const events = [];
  const silentKeyRef = { current: 0 };
  const soundKeyRef = { current: 0 };
  const rainCounts = { ...priorRainCounts };
  let n = 0;

  while (startMs + n * GIF_ON_SCREEN_MS < endMs) {
    const tSilent = startMs + n * GIF_ON_SCREEN_MS;
    const tSound = startMs + COMBINED_SOUND_STAGGER_MS + n * GIF_ON_SCREEN_MS;

    const dur = gifDuration(endMs, tSilent);
    const durS = gifDuration(endMs, tSound);
    const { silentIt, soundIt } = pickCombinedWave(
      events,
      tSilent,
      tSound,
      dur,
      durS,
      n,
      silentKeyRef,
      soundKeyRef,
      endMs,
      rainCounts
    );
    if (soundIt) events.push({ at: tSound, duration: durS, items: [soundIt] });
    if (silentIt) events.push({ at: tSilent, duration: dur, items: [silentIt] });

    n += 1;
    if (n > 5000) break;
  }

  return events.sort((a, b) => a.at - b.at);
}
