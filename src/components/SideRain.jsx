/**
 * Sağ/sol kenar şeritlerinde sürekli yağış — görsel çeldirici katmanı.
 *
 * Kurallar (bilinçli):
 * - Yalnızca çeldirici GIF penceresi açıkken görünür (`active`), yani zaten
 *   "çeldirici açık" fazlarında; faz kovaları / rapor etiketleri değişmez.
 * - Tıklanamaz (pointer-events: none) — basış, log, skor etkilenmez.
 * - Üçgen ve hedef mavisi (#2563EB) YOK: yağışa basış FA (I) sayılır,
 *   hedefle karışırsa I skoru yapay şişer.
 * - Damlalar yalnızca kenar şeritlerinde (sol ~%1–13, sağ ~%87–99), merkezdeki
 *   hedef alanına girmez.
 * - Konum/süre deterministik (Math.random yok) — her oturum aynı görünür.
 */

const DROPS_PER_SIDE = 9;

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

export function SideRain({ active }) {
  if (!active) return null;
  return (
    <div className="side-rain" aria-hidden="true">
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
