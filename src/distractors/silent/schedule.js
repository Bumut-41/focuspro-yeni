/**
 * Sadece sessiz gif penceresi (3–6 dk) — tamamen bağımsız modül.
 */

import { DISTRACTOR_GIF_KEYS, RAIN_GIF_KEYS } from "../../constants.js";
import { activeItemsOverlapping, isMovingItem, isVerticalKey } from "../../gifPlacementCore.js";
import {
  SILENT_GIF_ON_SCREEN_MS,
  SILENT_TRACK_INTERVAL_MS,
  SILENT_TRACK_STAGGER_MS
} from "../../distractorTiming.js";
import { pickSilentGif, pickSilentStaticBesideMover } from "./pick.js";

const BASE_MOVER_KEYS = ["top", "kosan", "kedi"];
const MOVER_KEYS = [...BASE_MOVER_KEYS, ...RAIN_GIF_KEYS];
const STATIC_GIF_KEYS = DISTRACTOR_GIF_KEYS.filter((k) => !BASE_MOVER_KEYS.includes(k));

/** Sessiz pencerede düşen top (yağış) daha sık; yatay hareketliler aynı kotada.
 *  Yağış GIF'leri (top gibi dikey düşen) her biri 3 kez. */
/** Yağış GIF'leri testte eşit: her biri toplam RAIN_TOTAL_PER_KEY kez (karar 16.12.2026).
 *  Sessiz blok en fazla bu kadar yerleştirir; eksik kalanı kombine blok tamamlar
 *  (profiles.js sessiz sayıları kombineye aktarır). */
export const RAIN_TOTAL_PER_KEY = 3;
/** İki bloğa yay: sessizde 2'şer, kalan 1'er kombinede. */
export const RAIN_SILENT_MAX = 2;
const SILENT_MOVER_MAX = {
  top: 9,
  kosan: 4,
  kedi: 4,
  ...Object.fromEntries(RAIN_GIF_KEYS.map((k) => [k, RAIN_SILENT_MAX]))
};
/** Diğer kenarda dikey GIF düşerken bu kenardan da yağdır (iki kenardan yağış) — her N slotta bir. */
const DOUBLE_RAIN_SLOT_PERIOD = 3;
const SILENT_MOVER_SLOT_PERIOD = 4;
/** top’a daha sık sıra ver (L/R yağış katmanı). */
const MOVER_TURN = ["top", "kosan", "top", "kedi", "top"];

function silentMoverMax(key) {
  return SILENT_MOVER_MAX[key] ?? 3;
}

function sortMoversByQuota(moverCounts, slotIndex) {
  const turn = Math.floor(slotIndex / SILENT_MOVER_SLOT_PERIOD) % MOVER_TURN.length;
  const preferredKey = MOVER_TURN[turn];
  return [...MOVER_KEYS].sort((a, b) => {
    const diff = (moverCounts[a] ?? 0) - (moverCounts[b] ?? 0);
    if (diff !== 0) return diff;
    if (a === preferredKey) return -1;
    if (b === preferredKey) return 1;
    return MOVER_KEYS.indexOf(a) - MOVER_KEYS.indexOf(b);
  });
}

function silentGifDuration(endMs, at) {
  return Math.min(SILENT_GIF_ON_SCREEN_MS, endMs - at);
}

function laneEventIndexForMover(key, moverCounts) {
  const n = moverCounts[key] ?? 0;
  if (key === "kosan") return n % 2 === 0 ? 0 : 8;
  if (key === "kedi") return n % 2 === 0 ? 8 : 0;
  if (isVerticalKey(key)) return n % 2 === 0 ? 0 : 1;
  return 0;
}

function tryPickMoverKey(key, at, duration, guard, events, active, moverCounts) {
  const laneStart = laneEventIndexForMover(key, moverCounts);
  for (let laneTry = 0; laneTry < 12; laneTry++) {
    const idx = laneStart + laneTry;
    const it = pickSilentGif([key], { current: idx }, at, duration, guard + idx, events, active);
    if (it) return it;
  }
  return null;
}

function trySilentMover(slotIndex, at, duration, guard, events, active, moverCounts, lastMoverKey) {
  if (slotIndex % SILENT_MOVER_SLOT_PERIOD !== 0) return null;
  if (active.some(isMovingItem)) return null;

  for (const key of sortMoversByQuota(moverCounts, slotIndex)) {
    if ((moverCounts[key] ?? 0) >= silentMoverMax(key)) continue;
    if (key === lastMoverKey.current) continue;
    const it = tryPickMoverKey(key, at, duration, guard, events, active, moverCounts);
    if (it) {
      moverCounts[it.key] = (moverCounts[it.key] ?? 0) + 1;
      lastMoverKey.current = it.key;
      return it;
    }
  }

  for (const key of sortMoversByQuota(moverCounts, slotIndex)) {
    if ((moverCounts[key] ?? 0) >= silentMoverMax(key)) continue;
    const it = tryPickMoverKey(key, at, duration, guard, events, active, moverCounts);
    if (it) {
      moverCounts[it.key] = (moverCounts[it.key] ?? 0) + 1;
      lastMoverKey.current = it.key;
      return it;
    }
  }
  return null;
}

/** Sıradaki dikey düşen GIF adayları: önce en az çıkmış yağış GIF'leri (eşitlik), sonra top.
 *  Eşitlikte sabit liste sırası → deterministik. */
function nextVerticalKeys(moverCounts) {
  const rain = [...RAIN_GIF_KEYS].sort(
    (a, b) => (moverCounts[a] ?? 0) - (moverCounts[b] ?? 0) || RAIN_GIF_KEYS.indexOf(a) - RAIN_GIF_KEYS.indexOf(b)
  );
  return [...rain, "top"];
}

function verticalTotal(moverCounts) {
  return ["top", ...RAIN_GIF_KEYS].reduce((s, k) => s + (moverCounts[k] ?? 0), 0);
}

function tryTopRainBesideStatics(at, duration, guard, events, active, moverCounts, lastMoverKey, verticalTurn) {
  if (active.some(isMovingItem)) return null;
  const hasStaticGif = active.some((x) => !isMovingItem(x));
  if (!hasStaticGif) return null;

  // Sol/sağ yağış dengesi: sıradaki taraf doluysa bu slot’ta yağdırma.
  const n = verticalTotal(moverCounts);
  const preferLeft = n % 2 === 0;
  const preferredArea = preferLeft ? "left" : "right";
  if (active.some((x) => x.area === preferredArea)) return null;

  for (const key of nextVerticalKeys(moverCounts)) {
    if ((moverCounts[key] ?? 0) >= silentMoverMax(key)) continue;
    const it = tryPickMoverKey(key, at, duration, guard, events, active, moverCounts);
    if (!it || it.area !== preferredArea) continue;
    moverCounts[key] = (moverCounts[key] ?? 0) + 1;
    lastMoverKey.current = key;
    verticalTurn.current += 1;
    return it;
  }
  return null;
}

/** Bir kenarda dikey GIF düşerken öbür kenardan da yağdır (iki kenardan yağış). */
function trySecondVertical(slotIndex, at, duration, guard, events, active, moverCounts, lastMoverKey, verticalTurn) {
  if (slotIndex % DOUBLE_RAIN_SLOT_PERIOD !== 0) return null;
  const movers = active.filter(isMovingItem);
  if (!movers.length || !movers.every((m) => isVerticalKey(m.key))) return null;
  for (const key of nextVerticalKeys(moverCounts)) {
    if ((moverCounts[key] ?? 0) >= silentMoverMax(key)) continue;
    if (active.some((x) => x.key === key)) continue;
    const it = tryPickMoverKey(key, at, duration, guard, events, active, moverCounts);
    if (!it) continue;
    moverCounts[key] = (moverCounts[key] ?? 0) + 1;
    lastMoverKey.current = key;
    verticalTurn.current += 1;
    return it;
  }
  return null;
}

function pickSilentTrackItem(
  slotIndex,
  keyRef,
  at,
  duration,
  guard,
  events,
  active,
  moverCounts,
  lastMoverKey,
  verticalTurn
) {
  if (active.some(isMovingItem)) {
    const second = trySecondVertical(slotIndex, at, duration, guard, events, active, moverCounts, lastMoverKey, verticalTurn);
    if (second) return second;
    return (
      pickSilentStaticBesideMover(STATIC_GIF_KEYS, keyRef, at, duration, guard, events, active) ??
      pickSilentGif(STATIC_GIF_KEYS, keyRef, at, duration, guard, events, active)
    );
  }

  // Ekranda başka gif varken sol/sağ yağış katmanı (top) öncelikli
  const rain = tryTopRainBesideStatics(at, duration, guard, events, active, moverCounts, lastMoverKey, verticalTurn);
  if (rain) return rain;

  const mover = trySilentMover(slotIndex, at, duration, guard, events, active, moverCounts, lastMoverKey);
  if (mover) return mover;

  return pickSilentGif(STATIC_GIF_KEYS, keyRef, at, duration, guard, events, active);
}

export function buildSilentGifWindow(startMs, endMs) {
  const events = [];
  const moverCounts = Object.fromEntries(MOVER_KEYS.map((k) => [k, 0]));
  const lastMoverKey = { current: null };
  const verticalTurn = { current: 0 };
  const tracks = [
    { t: startMs, keyRef: { current: 0 } },
    { t: startMs + SILENT_TRACK_STAGGER_MS, keyRef: { current: 4 } }
  ];
  let guard = 0;

  while (guard++ < 8000) {
    tracks.sort((a, b) => a.t - b.t);
    const tr = tracks[0];
    if (tr.t >= endMs) break;

    const at = tr.t;
    const duration = silentGifDuration(endMs, at);
    if (duration >= 400) {
      const active = activeItemsOverlapping(events, at, duration);
      const it = pickSilentTrackItem(
        guard,
        tr.keyRef,
        at,
        duration,
        guard,
        events,
        active,
        moverCounts,
        lastMoverKey,
        verticalTurn
      );
      if (it) events.push({ at, duration, items: [it] });
    }
    tr.t += SILENT_TRACK_INTERVAL_MS;
  }

  return events.sort((a, b) => a.at - b.at);
}
