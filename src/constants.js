export const SHAPES = [
  "circle",
  "square",
  "triangle",
  "diamond",
  "pentagon",
  "hexagon",
  "vertical",
  "horizontal",
  "plus",
  "xshape",
  // Hedef-benzeri non-target’lar (yalnızca düz dolu yukarı üçgen + mavi = hedef)
  "triangle_outline",
  "triangle_dashed",
  "triangle_hole",
  "triangle_right",
  "triangle_left",
  "triangle_down",
  "star",
  "triangle_dot_white",
  "triangle_bar",
  "triangle_dot_yellow",
  "triangle_tilt",
  "triangle_bevel"
];

/** Near-miss üçgen varyantları (düz dolu dik üçgen hariç). */
export const NEAR_MISS_SHAPES = [
  "triangle_outline",
  "triangle_dashed",
  "triangle_hole",
  "triangle_right",
  "triangle_left",
  "triangle_down",
  "triangle_dot_white",
  "triangle_bar",
  "triangle_dot_yellow",
  "triangle_tilt",
  "triangle_bevel"
];

/** Hedef üçgen dışındaki diğer şekiller. */
export const OTHER_SHAPES = [
  "circle",
  "square",
  "diamond",
  "pentagon",
  "hexagon",
  "vertical",
  "horizontal",
  "plus",
  "xshape",
  "star"
];

export const COLORS = [
  "#2563EB",
  "#16A34A",
  "#DC2626",
  "#F59E0B",
  "#7C3AED",
  "#0891B2",
  "#DB2777",
  "#65A30D",
  "#EA580C",
  "#0F172A"
];

/** Tüm çalıştırmalarda aynı hedef rengi (deterministik test). */
export const FIXED_TARGET_COLOR = COLORS[0];

/** Non-target “aynı şekil, farklı renk” havuzu. */
export const NON_TARGET_COLORS = COLORS.filter((c) => c !== FIXED_TARGET_COLOR);

/** Dosyalar: public/distractors/ — yoksa img onError ile gizlenir */
export const GIF_FILES = {
  top: { name: "Top", gif: "/distractors/top.gif", sound: "/distractors/top.mp3", size: 235 },
  kosan: { name: "Koşan İnsan", gif: "/distractors/kosan.gif", sound: "/distractors/kosan.mp3", size: 235 },
  kedi: { name: "Kedi", gif: "/distractors/kedi.gif", sound: "/distractors/kedi.mp3", size: 230 },
  araba: { name: "Araba", gif: "/distractors/araba.gif", sound: "/distractors/araba.mp3", size: 240 },
  agac: { name: "Ağaç", gif: "/distractors/agac.gif", sound: "/distractors/agac.mp3", size: 235 },
  arabakorna: { name: "Araba Korna", gif: "/distractors/arabakorna.gif", sound: "/distractors/arabakorna.mp3", size: 240 },
  asansor: { name: "Asansör", gif: "/distractors/asansor.gif", sound: "/distractors/asansor.mp3", size: 235 },
  camtemizlik: {
    name: "Cam Temizliği",
    gif: "/distractors/camtemizlik.gif",
    sound: "/distractors/camtemizlik.mp3",
    size: 240
  },
  kapi: { name: "Kapı", gif: "/distractors/kapi.gif", sound: "/distractors/kapi.mp3", size: 235 },
  motorsiklet: {
    name: "Motorsiklet",
    gif: "/distractors/motorsiklet.gif",
    sound: "/distractors/motorsiklet.mp3",
    size: 240
  },
  televizyon: {
    name: "Televizyon",
    gif: "/distractors/televizyon.gif",
    sound: "/distractors/televizyon.mp3",
    size: 240
  },
  // Yağış GIF'leri — top gibi kenardan yukarıdan aşağı düşer; sessiz (ses dosyası yok).
  yagis_yildiz: { name: "Yağış – Yıldız", gif: "/distractors/yagis/yildiz.gif", sound: null, size: 235 },
  yagis_kalp: { name: "Yağış – Kalp", gif: "/distractors/yagis/kalp.gif", sound: null, size: 235 },
  yagis_para: { name: "Yağış – Para", gif: "/distractors/yagis/para.gif", sound: null, size: 235 },
  yagis_baloncuk: { name: "Yağış – Baloncuk", gif: "/distractors/yagis/baloncuk.gif", sound: null, size: 235 },
  yagis_begeni: { name: "Yağış – Beğeni", gif: "/distractors/yagis/begeni.gif", sound: null, size: 235 }
};

/**
 * Yağış GIF'leri: top ile aynı mantık (dikey düşen, sessiz). DISTRACTOR_GIF_KEYS'e EKLENMEZ —
 * o liste sesli gif havuzu olarak da kullanılıyor; yağışın sesi yok.
 */
export const RAIN_GIF_KEYS = ["yagis_yildiz", "yagis_kalp", "yagis_para", "yagis_baloncuk", "yagis_begeni"];

export const INDEPENDENT_SOUNDS = {
  alarm: "/distractors/alarm.mp3",
  cekic: "/distractors/cekic.mp3",
  gemi: "/distractors/gemi.mp3",
  sudamlasi: "/distractors/sudamlasi.mp3",
  kussesi: "/distractors/kussesi.mp3",
  hilti: "/distractors/hilti.mp3",
  tren: "/distractors/tren.mp3",
  matkap: "/distractors/matkap.mp3",
  insan: "/distractors/insan.mp3",
  testere: "/distractors/testere.mp3"
};

/** Deterministik çeldirici sırası (sabit dizi — test her koşuda aynı). */
export const DISTRACTOR_GIF_KEYS = [
  "top",
  "kosan",
  "kedi",
  "araba",
  "agac",
  "arabakorna",
  "asansor",
  "camtemizlik",
  "kapi",
  "motorsiklet",
  "televizyon"
];

export const DISTRACTOR_SOUND_KEYS = [
  "alarm",
  "cekic",
  "gemi",
  "sudamlasi",
  "kussesi",
  "hilti",
  "tren",
  "matkap",
  "insan",
  "testere"
];

/** Sesli gif penceresinde dönen gifler */
export const DISTRACTOR_SOUND_GIF_KEYS = DISTRACTOR_GIF_KEYS;

