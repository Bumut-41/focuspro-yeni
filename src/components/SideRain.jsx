import { useEffect, useState } from "react";

/**
 * Sağ/sol kenar şeritlerinde sürekli yağış — görsel çeldirici katmanı.
 *
 * İki parça karışık akar:
 *  1) Küçük şekil damlaları (daire / yuvarlak kare / damla)
 *  2) Yağış GIF'leri (public/distractors/yagis/*.gif) — her kenarda bir GIF,
 *     belirli aralıkla sıradaki GIF'e geçer.
 *
 * Kurallar (bilinçli):
 * - Yalnızca çeldirici GIF penceresi açıkken görünür (`active`), yani zaten
 *   "çeldirici açık" fazlarında; faz kovaları / rapor etiketleri değişmez.
 * - Tıklanamaz (pointer-events: none) — basış, log, skor etkilenmez.
 * - Şekil damlalarında üçgen ve hedef mavisi (#2563EB) YOK: yağışa basış FA (I)
 *   sayılır, hedefle karışırsa I skoru yapay şişer.
 * - Yalnızca kenar şeritlerinde; merkezdeki hedef alanına girmez.
 * - Sıra/konum deterministik (Math.random yok).
 */

/** Yeni yağış GIF'i eklemek: dosyayı public/distractors/yagis/ altına koy, buraya ekle,
 *  scripts/check-distractors.mjs → RAIN_GIF_KEYS listesine de ekle. */
const RAIN_GIFS = [
  { key: "yildiz", mode: "tile" },
  { key: "kalp", mode: "tile" },
  { key: "para", mode: "tile" },
  { key: "baloncuk", mode: "tile" },
  { key: "begeni", mode: "bottom" } // dibe yığılan animasyon — tekrarlanmaz, alta oturur
].map((g) => ({ ...g, src: `/distractors/yagis/${g.key}.gif` }));

/** Her kenarda bir GIF kaç ms kalır (GIF döngüleri ~5–6 sn). */
const RAIN_GIF_SWITCH_MS = 6000;

/** Test sayfası açılınca GIF'leri önceden yükle — çeldirici anında takılmasın. */
if (typeof window !== "undefined") {
  for (const g of RAIN_GIFS) {
    const img = new Image();
    img.src = g.src;
  }
}

/** Her yeni çeldirici penceresinde farklı GIF'le başlamak için sayaç (sayfa ömrü boyunca). */
let windowCounter = 0;

const DROPS_PER_SIDE = 6;

/** Hedef mavisi ve üçgen yok; yumuşak, dikkat çekici ama hedefle karışmayan tonlar. */
const DROP_COLORS = [
  "rgba(71, 85, 105, 0.55)", // gri-mavi
  "rgba(234, 88, 12, 0.55)", // turuncu
  "rgba(13, 148, 136, 0.55)", // camgöbeği
  "rgba(147, 51, 234, 0.45)", // mor
  "rgba(100, 116, 139, 0.45)" // gri
];

/** 0 = daire, 1 = yuvarlatılmış kare, 2 = damla */
const DROP_KINDS = 3;

function buildDrops(side) {
  const seed = side === "left" ? 7 : 19;
  return Array.from({ length: DROPS_PER_SIDE }, (_, i) => {
    const n = (seed * (i + 5) * 31 + i * 13) % 97;
    const lane = 1 + ((n * 7) % 12); // 1..12 (%)
    return {
      id: `${side}-${i}`,
      left: side === "left" ? lane : 99 - lane - 2,
      delayS: (((n * 41) % 3200) / 1000).toFixed(2),
      durationS: (2.6 + ((n * 11) % 22) / 10).toFixed(2), // 2.6–4.7 sn
      size: 10 + (n % 12), // 10–21 px
      color: DROP_COLORS[n % DROP_COLORS.length],
      kind: n % DROP_KINDS
    };
  });
}

const DROPS = [...buildDrops("left"), ...buildDrops("right")];

function dropShapeStyle(kind, size) {
  if (kind === 0) return { borderRadius: "50%" };
  if (kind === 1) return { borderRadius: Math.max(2, Math.round(size / 5)) };
  // damla: üstü sivri, altı yuvarlak
  return { borderRadius: "50% 50% 50% 50% / 60% 60% 40% 40%", height: Math.round(size * 1.35) };
}

function RainGifStrip({ side, gif }) {
  return (
    <div
      className={`side-rain-gif side-rain-gif--${side} side-rain-gif--${gif.mode}`}
      style={{ backgroundImage: `url("${gif.src}")` }}
    />
  );
}

export function SideRain({ active }) {
  const [step, setStep] = useState(0);
  const [base, setBase] = useState(0);

  useEffect(() => {
    if (!active) return undefined;
    setBase(windowCounter++);
    setStep(0);
    const id = setInterval(() => setStep((s) => s + 1), RAIN_GIF_SWITCH_MS);
    return () => clearInterval(id);
  }, [active]);

  if (!active) return null;

  const n = RAIN_GIFS.length;
  const leftGif = RAIN_GIFS[(base + step) % n];
  // Sağ kenar sola göre kaydırılmış sırada — iki kenarda aynı GIF olmaz.
  const rightGif = RAIN_GIFS[(base + step + 2) % n];

  return (
    <div className="side-rain" aria-hidden="true">
      <RainGifStrip key={`left-${leftGif.key}`} side="left" gif={leftGif} />
      <RainGifStrip key={`right-${rightGif.key}`} side="right" gif={rightGif} />
      {DROPS.map((d) => (
        <span
          key={d.id}
          className="side-rain-drop"
          style={{
            left: `${d.left}%`,
            width: d.size,
            height: d.size,
            background: d.color,
            animationDelay: `-${d.delayS}s`,
            animationDuration: `${d.durationS}s`,
            ...dropShapeStyle(d.kind, d.size)
          }}
        />
      ))}
    </div>
  );
}
