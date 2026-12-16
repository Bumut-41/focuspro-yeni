import { useCallback, useEffect, useRef, useState } from "react";
import {
  COLORS,
  FIXED_TARGET_COLOR,
  GIF_FILES,
  INDEPENDENT_SOUNDS,
  NEAR_MISS_SHAPES,
  NON_TARGET_COLORS,
  OTHER_SHAPES
} from "./constants.js";
import { isMovingItem, isVerticalKey, pairViolatesPlacement } from "./gifPlacementCore.js";
import { pickSeeded, resetSeed, seededRandom } from "./random.js";
import { activeDecoysAt } from "./distractors/decoys/schedule.js";

/** Takip edilecek hedef şekil (tüm test boyunca sabit). */
const FIXED_TARGET_SHAPE = "triangle";

/**
 * Test deterministik: aynı profilde her koşu — aynı hedef renk, aynı uyaran sırası (LCG),
 * çeldiriciler profildeki sabit `at` zamanlarında. Zamanlama setTimeout ile planlanır.
 */
export function useAttentionTest(profile, { onFinished } = {}) {
  const [target, setTarget] = useState(null);
  const [scene, setScene] = useState(null);
  const [gifs, setGifs] = useState([]);
  /** Hedefin üstünde/altında hedef-benzeri simgeler (profile.decoyEvents). */
  const [decoys, setDecoys] = useState([]);
  const decoysRef = useRef([]);
  const [running, setRunning] = useState(false);
  const [testElapsedMs, setTestElapsedMs] = useState(0);

  const targetRef = useRef(null);
  const logRef = useRef([]);
  const trialRef = useRef(null);
  const timerRef = useRef(null);
  const clockRef = useRef(null);
  const eventTimers = useRef([]);
  const lastKey = useRef(0);
  const audioMap = useRef({});
  const playing = useRef(false);
  const gifIds = useRef([]);
  const silentGifIds = useRef([]);
  const soundGifIds = useRef([]);
  const soloSoundId = useRef(null);
  const gifLanesOnScreen = useRef(new Set());
  const gifKeysOnScreen = useRef(new Set());
  const gifMetaOnScreen = useRef([]);
  const gifEventsFiredRef = useRef(new Set());
  const soundEventsFiredRef = useRef(new Set());
  const distractorClockRef = useRef(null);

  /** Deneme zaman çizelgesi (performans kayması yerine planlanan ms). */
  const scheduleMsRef = useRef(0);
  const eventIdSeqRef = useRef(0);
  const testStartPerfRef = useRef(null);
  const pressTimelineRef = useRef([]);
  const sceneRef = useRef(null);
  /** Peş peşe mavi üçgen (hedef) sayacı — alışmayı azaltır. */
  const targetStreakRef = useRef(0);

  const nextTrialRef = useRef(null);

  const elapsedMs = useCallback(() => {
    if (testStartPerfRef.current == null) return 0;
    return Math.round(performance.now() - testStartPerfRef.current);
  }, []);

  const trialToLog = useCallback((t) => {
    return {
      trialNumber: t.trialNumber,
      section: t.section,
      isTarget: t.isTarget,
      shownShape: t.shownShape,
      shownColor: t.shownColor,
      targetShape: t.targetShape,
      targetColor: t.targetColor,
      responded: t.responded,
      reactionTime: t.reactionTime || 0,
      responseCount: Math.max(t.responses.length, t.trialPresses?.length ?? 0),
      onsetMs: t.onsetMs,
      offsetMs: t.offsetMs ?? null,
      trialPresses: t.trialPresses ?? []
    };
  }, []);

  const mkTarget = useCallback(() => {
    const next = { shape: FIXED_TARGET_SHAPE, color: FIXED_TARGET_COLOR };
    targetRef.current = next;
    setTarget(next);
  }, []);

  const clearEvents = useCallback(() => {
    eventTimers.current.forEach(clearTimeout);
    eventTimers.current = [];
    if (distractorClockRef.current) {
      clearTimeout(distractorClockRef.current);
      distractorClockRef.current = null;
    }
  }, []);

  const stopAudio = useCallback(() => {
    Object.values(audioMap.current).forEach((a) => {
      if (a) {
        a.pause();
        a.currentTime = 0;
        a.src = "";
      }
    });
    audioMap.current = {};
    soloSoundId.current = null;
    soundGifIds.current = [];
    silentGifIds.current = [];
  }, []);

  const stopAll = useCallback(() => {
    clearEvents();
    stopAudio();
    gifIds.current = [];
    silentGifIds.current = [];
    soundGifIds.current = [];
    gifLanesOnScreen.current.clear();
    gifKeysOnScreen.current.clear();
    gifMetaOnScreen.current = [];
    setGifs([]);
    decoysRef.current = [];
    setDecoys([]);
  }, [clearEvents, stopAudio]);

  const removeGif = useCallback((id) => {
    const a = audioMap.current[id];
    if (a) {
      a.pause();
      delete audioMap.current[id];
    }
    gifIds.current = gifIds.current.filter((x) => x !== id);
    silentGifIds.current = silentGifIds.current.filter((x) => x !== id);
    soundGifIds.current = soundGifIds.current.filter((x) => x !== id);
    setGifs((p) => {
      const gone = p.find((g) => g.id === id);
      if (gone?.laneId) gifLanesOnScreen.current.delete(gone.laneId);
      if (gone?.gifKey) gifKeysOnScreen.current.delete(gone.gifKey);
      gifMetaOnScreen.current = gifMetaOnScreen.current.filter((x) => x.id !== id);
      return p.filter((g) => g.id !== id);
    });
  }, []);

  const canAdd = useCallback((items) => {
    const nS = items.filter((i) => !i.silent).length;
    const nZ = items.filter((i) => i.silent).length;
    if (!items.length) return false;
    if (gifIds.current.length + items.length > 2) return false;
    if (soundGifIds.current.length + nS > 1) return false;
    if (silentGifIds.current.length + nZ > 2) return false;
    if (nS > 1 || nZ > 2) return false;
    if (nS > 0 && soundGifIds.current.length > 0) return false;

    const screenMovers = gifMetaOnScreen.current.filter((ex) => isMovingItem(ex));
    const incomingMovers = items.filter((it) => isMovingItem({ key: it.gifKey, movement: it.movement }));
    if (incomingMovers.length > 1) return false;
    if (screenMovers.length && incomingMovers.length) {
      // İstisna: iki dikey düşen GIF (top / yağış) farklı kenarlarda aynı anda olabilir.
      const inc = incomingMovers[0];
      const okDouble =
        isVerticalKey(inc.gifKey) &&
        screenMovers.every((m) => isVerticalKey(m.key) && m.area !== inc.area);
      if (!okDouble) return false;
    }

    for (const it of items) {
      if (it.laneId && gifLanesOnScreen.current.has(it.laneId)) return false;
      if (it.gifKey && gifKeysOnScreen.current.has(it.gifKey)) return false;
      const next = {
        key: it.gifKey,
        movement: it.movement ?? "static",
        laneId: it.laneId,
        left: it.left,
        top: it.top,
        area: it.area
      };
      for (const ex of gifMetaOnScreen.current) {
        if (pairViolatesPlacement(ex, next)) return false;
      }
    }
    return true;
  }, []);

  const showGif = useCallback(
    (idx, attempt = 0) => {
      const ev = profile.gifEvents[idx];
      if (!ev || !playing.current) return;
      const now = elapsedMs();
      if (now >= ev.at + ev.duration) return;

      const seq = eventIdSeqRef.current++;
      const items = ev.items
        .map((raw, i) => {
          const f = GIF_FILES[raw.key];
          if (!f) return null;
          return {
            id: `g-${idx}-${i}-${seq}`,
            gifKey: raw.key,
            gif: f.gif,
            sound: raw.silent ? null : f.sound,
            area: raw.area,
            zone: raw.zone,
            laneId: raw.laneId,
            left: raw.left,
            top: raw.top,
            movement: raw.movement ?? "static",
            size: f.size,
            duration: ev.duration,
            silent: raw.silent !== false
          };
        })
        .filter(Boolean);
      if (!items.length) return;

      if (!canAdd(items)) {
        if (attempt < 16 && now < ev.at + ev.duration - 50) {
          eventTimers.current.push(setTimeout(() => showGif(idx, attempt + 1), 50));
        }
        return;
      }

      items.forEach((it) => {
        if (it.laneId) gifLanesOnScreen.current.add(it.laneId);
        if (it.gifKey) gifKeysOnScreen.current.add(it.gifKey);
        gifMetaOnScreen.current.push({
          id: it.id,
          key: it.gifKey,
          movement: it.movement ?? "static",
          laneId: it.laneId,
          left: it.left,
          top: it.top,
          area: it.area
        });
      });
      gifIds.current = [...gifIds.current, ...items.map((x) => x.id)];
      silentGifIds.current = [...silentGifIds.current, ...items.filter((x) => x.silent).map((x) => x.id)];
      soundGifIds.current = [...soundGifIds.current, ...items.filter((x) => x.sound).map((x) => x.id)];
      setGifs((p) => [...p, ...items]);
      const plannedEnd = ev.at + ev.duration;
      const removeIn = Math.max(0, plannedEnd - elapsedMs());
      items.forEach((it) => {
        if (it.sound) {
          const a = new Audio(it.sound);
          a.loop = true;
          a.volume = 0.65;
          audioMap.current[it.id] = a;
          a.play().catch(() => removeGif(it.id));
        }
        eventTimers.current.push(setTimeout(() => removeGif(it.id), removeIn));
      });
    },
    [canAdd, elapsedMs, profile.gifEvents, removeGif]
  );

  const playSolo = useCallback(
    (idx) => {
      const ev = profile.soundEvents[idx];
      if (!ev || !playing.current) return;
      const path = INDEPENDENT_SOUNDS[ev.key];
      if (!path) return;
      // Aynı anda 1 ses çalsın. (Schedule artık overlap üretmediği için drop olmaz.)
      if (soloSoundId.current) return;
      const id = `s-${idx}-${eventIdSeqRef.current++}`;
      const a = new Audio(path);
      a.volume = 0.65;
      audioMap.current[id] = a;
      soloSoundId.current = id;
      const finish = () => {
        a.pause();
        delete audioMap.current[id];
        if (soloSoundId.current === id) soloSoundId.current = null;
      };
      a.onended = finish;
      a.play().catch(() => {
        delete audioMap.current[id];
        soloSoundId.current = null;
      });
      eventTimers.current.push(
        setTimeout(() => {
          finish();
        }, ev.duration)
      );
    },
    [profile.soundEvents]
  );

  const scheduleDistractors = useCallback(() => {
    clearEvents();
    if (distractorClockRef.current) {
      clearTimeout(distractorClockRef.current);
      distractorClockRef.current = null;
    }
    gifEventsFiredRef.current = new Set();
    soundEventsFiredRef.current = new Set();

    const tick = () => {
      if (!playing.current) return;
      const now = elapsedMs();
      profile.gifEvents.forEach((ev, i) => {
        if (gifEventsFiredRef.current.has(i)) return;
        if (now >= ev.at) {
          gifEventsFiredRef.current.add(i);
          showGif(i);
        }
      });
      // Hedef-benzeri simgeler: test saatine göre aç/kapa (planlanan aralık dışında asla görünmez).
      const activeDecoys = activeDecoysAt(profile.decoyEvents, now);
      const prevIds = decoysRef.current.map((d) => d.id).join("|");
      const nextIds = activeDecoys.map((d) => d.id).join("|");
      if (prevIds !== nextIds) {
        decoysRef.current = activeDecoys;
        setDecoys(activeDecoys);
      }
      profile.soundEvents.forEach((ev, i) => {
        if (soundEventsFiredRef.current.has(i)) return;
        if (now >= ev.at) {
          soundEventsFiredRef.current.add(i);
          playSolo(i);
        }
      });
      distractorClockRef.current = setTimeout(tick, 40);
      eventTimers.current.push(distractorClockRef.current);
    };
    tick();
  }, [clearEvents, elapsedMs, profile.gifEvents, profile.soundEvents, profile.decoyEvents, playSolo, showGif]);

  const flushTrial = useCallback(() => {
    const t = trialRef.current;
    if (t) logRef.current.push(trialToLog(t));
    trialRef.current = null;
  }, [trialToLog]);

  const endTest = useCallback(() => {
    clearTimeout(timerRef.current);
    clearTimeout(clockRef.current);
    flushTrial();
    setScene(null);
    playing.current = false;
    setRunning(false);
    stopAll();
    const snapshot = logRef.current.slice();
    const targetSnap = targetRef.current ? { shape: targetRef.current.shape, color: targetRef.current.color } : null;
    const pressSnap = pressTimelineRef.current.slice();
    onFinished?.(snapshot, targetSnap, pressSnap);
  }, [flushTrial, onFinished, stopAll]);

  /**
   * Non-target ağırlıkları (hedef = dik dolu mavi üçgen hariç):
   * ~28% aynı dik dolu üçgen ama mavi değil;
   * ~45% near-miss üçgen (çoğu mavi);
   * kalan diğer şekiller.
   */
  const nonTarget = useCallback(() => {
    const roll = seededRandom();
    if (roll < 0.28) {
      return { shape: FIXED_TARGET_SHAPE, color: pickSeeded(NON_TARGET_COLORS) };
    }
    if (roll < 0.28 + 0.45) {
      const shape = pickSeeded(NEAR_MISS_SHAPES);
      const color = seededRandom() < 0.72 ? FIXED_TARGET_COLOR : pickSeeded(NON_TARGET_COLORS);
      return { shape, color };
    }
    return { shape: pickSeeded(OTHER_SHAPES), color: pickSeeded(COLORS) };
  }, []);

  const nextTrial = useCallback(() => {
    if (!playing.current) return;
    const ms = scheduleMsRef.current;
    if (ms >= profile.durationMs) {
      endTest();
      return;
    }
    const ph = profile.phases.find((p) => ms < p.end) ?? profile.phases.at(-1);
    const n = logRef.current.length + 1;
    const maxStreak = Number(profile.maxTargetStreak) > 0 ? Number(profile.maxTargetStreak) : 99;
    let isT = seededRandom() < profile.targetProbability;
    // Mavi üçgen peş peşe gelmesin (maxTargetStreak)
    if (isT && targetStreakRef.current >= maxStreak) {
      isT = false;
    }
    if (isT) targetStreakRef.current += 1;
    else targetStreakRef.current = 0;
    const cur = targetRef.current;
    const shown = isT ? { ...cur } : nonTarget();
    const onsetMs = elapsedMs();
    trialRef.current = {
      trialNumber: n,
      section: ph.name,
      isTarget: isT,
      shownShape: shown.shape,
      shownColor: shown.color,
      targetShape: cur.shape,
      targetColor: cur.color,
      responded: false,
      reactionTime: 0,
      responses: [],
      onsetMs,
      offsetMs: null,
      trialPresses: [],
      startTime: performance.now()
    };
    const sceneShape = { shape: shown.shape, color: shown.color };
    sceneRef.current = sceneShape;
    setScene(sceneShape);
    const stim = ph.stimulus;
    const gap = ph.gap;
    timerRef.current = setTimeout(() => {
      sceneRef.current = null;
      setScene(null);
      const t = trialRef.current;
      if (t) {
        t.offsetMs = elapsedMs();
      }
      scheduleMsRef.current += stim;
      if (scheduleMsRef.current >= profile.durationMs) {
        flushTrial();
        endTest();
        return;
      }
      timerRef.current = setTimeout(() => {
        flushTrial();
        scheduleMsRef.current += gap;
        if (scheduleMsRef.current >= profile.durationMs) {
          endTest();
          return;
        }
        nextTrialRef.current();
      }, gap);
    }, stim);
  }, [
    elapsedMs,
    endTest,
    flushTrial,
    nonTarget,
    profile.durationMs,
    profile.maxTargetStreak,
    profile.phases,
    profile.targetProbability,
    trialToLog
  ]);

  nextTrialRef.current = nextTrial;

  const recordPress = useCallback(() => {
    if (!playing.current || testStartPerfRef.current == null) return;
    const atMs = elapsedMs();
    const t = trialRef.current;
    const onScreen = sceneRef.current;
    const tgt = targetRef.current;
    const lateMs = profile.lateResponseMs;

    let errorType = "none";
    let isCorrectHit = false;
    let reactionMs = null;
    let pressInTrial = null;

    if (!t) {
      errorType = "idle";
    } else if (!onScreen) {
      // Boşluk anı: hedef denemesine gecikmeli de olsa doğru tepki sayılır (dikkat); süre T'de değerlendirilir.
      pressInTrial = t.trialPresses.length + 1;
      reactionMs = atMs - t.onsetMs;
      if (t.isTarget) {
        const isFirst = t.trialPresses.length === 0;
        if (isFirst) {
          isCorrectHit = true;
          errorType = reactionMs > lateMs ? "late" : "none";
        } else {
          errorType = "multi";
        }
        t.trialPresses.push({ atMs, reactionMs });
      } else {
        errorType = "idle";
      }
    } else {
      pressInTrial = t.trialPresses.length + 1;
      reactionMs = atMs - t.onsetMs;
      if (t.isTarget) {
        const isFirst = t.trialPresses.length === 0;
        if (isFirst) {
          isCorrectHit = true;
          errorType = reactionMs > lateMs ? "late" : "none";
        } else {
          errorType = "multi";
        }
      } else {
        errorType = pressInTrial > 1 ? "multi" : "false_alarm";
      }
      t.trialPresses.push({ atMs, reactionMs });
    }

    pressTimelineRef.current.push({
      pressIndex: pressTimelineRef.current.length + 1,
      pressInTrial,
      atMs,
      trialNumber: t?.trialNumber ?? null,
      section: t?.section ?? null,
      onScreen: onScreen ? { shape: onScreen.shape, color: onScreen.color } : null,
      shownShape: t?.shownShape ?? onScreen?.shape ?? null,
      shownColor: t?.shownColor ?? onScreen?.color ?? null,
      targetShape: tgt?.shape ?? null,
      targetColor: tgt?.color ?? null,
      isTargetOnScreen: Boolean(t?.isTarget && onScreen),
      isWrongSymbol: Boolean(onScreen && t && !t.isTarget),
      errorType,
      isCorrectHit,
      reactionMs,
      // Basış anında üst/alt bölgede hedef-benzeri simge var mıydı (skor etkilenmez; analiz için)
      decoysOnScreen: decoysRef.current.length
        ? decoysRef.current.map((d) => ({ id: d.decoyId, shape: d.shape, color: d.color, zone: d.zone }))
        : null
    });
  }, [elapsedMs, profile.lateResponseMs]);

  const respond = useCallback(() => {
    const t = trialRef.current;
    if (!t) return;
    const now = performance.now();
    t.responses.push(now);
    if (!t.responded) {
      t.responded = true;
      t.reactionTime = now - t.startTime;
    }
  }, []);

  const register = useCallback(() => {
    recordPress();
    respond();
  }, [recordPress, respond]);

  const start = useCallback(() => {
    resetSeed();
    scheduleMsRef.current = 0;
    eventIdSeqRef.current = 0;
    logRef.current = [];
    pressTimelineRef.current = [];
    targetStreakRef.current = 0;
    testStartPerfRef.current = performance.now();
    trialRef.current = null;
    lastKey.current = 0;
    clearTimeout(timerRef.current);
    clearTimeout(clockRef.current);
    stopAll();
    sceneRef.current = null;
    setScene(null);
    playing.current = true;
    setRunning(true);
    scheduleDistractors();
    clockRef.current = setTimeout(endTest, profile.durationMs);
    nextTrialRef.current();
  }, [endTest, profile.durationMs, scheduleDistractors, stopAll]);

  const resetAfterReport = useCallback(() => {
    clearTimeout(timerRef.current);
    clearTimeout(clockRef.current);
    playing.current = false;
    stopAll();
    logRef.current = [];
    pressTimelineRef.current = [];
    testStartPerfRef.current = null;
    trialRef.current = null;
    scheduleMsRef.current = 0;
    sceneRef.current = null;
    setScene(null);
    resetSeed();
    mkTarget();
  }, [mkTarget, stopAll]);

  useEffect(() => {
    sceneRef.current = scene;
  }, [scene]);

  useEffect(() => {
    if (!running) {
      setTestElapsedMs(0);
      return undefined;
    }
    const tick = () => {
      if (testStartPerfRef.current != null) {
        setTestElapsedMs(Math.round(performance.now() - testStartPerfRef.current));
      }
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [running]);

  useEffect(() => {
    mkTarget();
    return () => {
      clearTimeout(timerRef.current);
      clearTimeout(clockRef.current);
      stopAll();
    };
  }, [profile.key, mkTarget, stopAll]);

  useEffect(() => {
    const kd = (e) => {
      const el = document.activeElement;
      const typing =
        el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      if (e.code === "Space" && !typing && playing.current) {
        e.preventDefault();
        register();
      }
    };
    window.addEventListener("keydown", kd);
    return () => window.removeEventListener("keydown", kd);
  }, [register]);

  return {
    target,
    scene,
    gifs,
    decoys,
    running,
    testElapsedMs,
    testDurationMs: profile.durationMs,
    start,
    register,
    resetAfterReport
  };
}
