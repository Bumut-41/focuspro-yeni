import {
  Chart,
  Filler,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  LineController,
  Legend,
  Tooltip
} from "chart.js";
import {
  getReportPhaseChartScores,
  computeDetailedMetricsV4,
  computeReportDetailedMetrics,
  getScores
} from "./reportHelpers.js";
import { getReportPdfStrings } from "./i18n/reportPdfStrings.js";
import { getStrings } from "./i18n/index.js";
import { normBand } from "./reportNorms.js";

Chart.register(CategoryScale, LinearScale, PointElement, LineElement, LineController, Legend, Tooltip, Filler);

const COMBINED_COLORS = {
  attention: "#2563eb",
  timing: "#0d9488",
  impulsivity: "#ef4444",
  hyperactivity: "#d4a574"
};

function indexMeta(locale = "tr") {
  const r = getStrings(locale).report;
  // Kurumsal PDF: tek tip daire nokta; ayrım renk + çizgi stiliyle (dönen kare / üçgen yok)
  return {
    attention: {
      title: r.attention.replace(/^A — /, ""),
      field: "attention",
      color: "#2563eb",
      pointStyle: "circle",
      borderDash: []
    },
    timing: {
      title: r.timing.replace(/^T — /, ""),
      field: "timing",
      color: "#0d9488",
      pointStyle: "circle",
      borderDash: [8, 4]
    },
    impulsivity: {
      title: r.impulsivity.replace(/^I — /, ""),
      field: "impulsivity",
      color: "#dc2626",
      pointStyle: "circle",
      borderDash: [4, 4]
    },
    hyperactivity: {
      title: r.hyperactivity.replace(/^H — /, ""),
      field: "hyperactivity",
      color: "#b45309",
      pointStyle: "circle",
      borderDash: [6, 3]
    }
  };
}

/** 8 nokta — birleşik grafik serisi. */
export function getProfilePhaseSeries(logs, profile) {
  return getReportPhaseChartScores(logs, profile);
}

/** PDF grafik çözünürlüğü (31.12.2026): 3x çizilir, PDF'te sabit genişlikte yerleşir → keskin görüntü. */
const CHART_PIXEL_RATIO = 3;
const CHART_FONT = "Helvetica, Arial, sans-serif";
const INK = "#0f172a";
const INK_SOFT = "#475569";
const INK_MUTED = "#94a3b8";
const GRID = "#eef2f7";

/** Beyaz kart zemini: sayfa filigranı grafiğin arkasından görünmesin. */
const cardBackgroundPlugin = {
  id: "fpCardBackground",
  beforeDraw(chart) {
    const { ctx, width, height } = chart;
    ctx.save();
    ctx.fillStyle = "#ffffff";
    const r = 10;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.arcTo(width, 0, width, height, r);
    ctx.arcTo(width, height, 0, height, r);
    ctx.arcTo(0, height, 0, 0, r);
    ctx.arcTo(0, 0, width, 0, r);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
};

function renderChart(config, width = 520, height = 250) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const userOpts = config.options || {};
  const userPlugins = userOpts.plugins || {};
  const chart = new Chart(canvas.getContext("2d"), {
    ...config,
    plugins: [cardBackgroundPlugin, ...(config.plugins || [])],
    options: {
      ...userOpts,
      responsive: false,
      animation: false,
      maintainAspectRatio: false,
      devicePixelRatio: CHART_PIXEL_RATIO,
      // 100 puandaki çizgi/nokta kesilmesin
      datasets: { line: { clip: false } },
      font: { family: CHART_FONT },
      plugins: {
        legend: { display: false },
        tooltip: { enabled: false },
        ...userPlugins
      }
    }
  });
  chart.update("none");
  const url = canvas.toDataURL("image/png", 1);
  chart.destroy();
  return url;
}

function chartYScale(step = 20) {
  // 0–100 skor (içerik aynı); üstteki puan etiketleri için yer layout.padding ile açılır
  return {
    min: 0,
    max: 100,
    ticks: {
      stepSize: step,
      color: INK_MUTED,
      font: { size: 10, family: CHART_FONT },
      padding: 6
    },
    border: { display: false },
    grid: {
      color: (ctx) => (ctx.tick?.value === 0 ? "#cbd5e1" : GRID),
      lineWidth: 1,
      drawTicks: false
    }
  };
}

/** X ekseni: faz adı (koyu) + süre (soluk) iki satır, düz yazı. */
function chartXScale() {
  return {
    grid: { display: false },
    border: { display: false },
    ticks: {
      autoSkip: false,
      maxRotation: 0,
      minRotation: 0,
      padding: 8,
      color: INK_SOFT,
      font: { size: 10, family: CHART_FONT, weight: "600" }
    }
  };
}

const RADAR_AXES = {
  tr: [
    { code: "A", lines: ["DİKKAT"], color: "#2563eb", key: "attention" },
    { code: "T", lines: ["ZAMANLAMA"], color: "#16a34a", key: "timing" },
    { code: "I", lines: ["DÜRTÜSELLİK"], color: "#f97316", key: "impulsivity" },
    { code: "H", lines: ["MOTOR", "KONTROL"], color: "#ef4444", key: "hyperactivity" },
    { code: "C", lines: ["ÇELDİRİCİ", "DİRENCİ"], color: "#7c3aed", key: "distractor" }
  ],
  en: [
    { code: "A", lines: ["ATTENTION"], color: "#2563eb", key: "attention" },
    { code: "T", lines: ["TIMING"], color: "#16a34a", key: "timing" },
    { code: "I", lines: ["IMPULSIVITY"], color: "#f97316", key: "impulsivity" },
    { code: "H", lines: ["MOTOR", "CONTROL"], color: "#ef4444", key: "hyperactivity" },
    { code: "C", lines: ["DISTRACTOR", "RESISTANCE"], color: "#7c3aed", key: "distractor" }
  ],
  it: [
    { code: "A", lines: ["ATTENZIONE"], color: "#2563eb", key: "attention" },
    { code: "T", lines: ["TEMPISMO"], color: "#16a34a", key: "timing" },
    { code: "I", lines: ["IMPULSIVITÀ"], color: "#f97316", key: "impulsivity" },
    { code: "H", lines: ["MOTORIO", "CONTROLLO"], color: "#ef4444", key: "hyperactivity" },
    { code: "C", lines: ["DISTRATTORI", "RESISTENZA"], color: "#7c3aed", key: "distractor" }
  ]
};

function clampScore(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

function distractorResistanceScore(phaseRows, scores) {
  const distractorKeys = new Set(["gorsel2", "isitsel2", "kombine2"]);
  const rows = phaseRows.filter((row) => distractorKeys.has(row.phaseKey));
  const source = rows.length ? rows : phaseRows;
  if (!source.length) {
    return Math.round((scores.attention + scores.timing + scores.impulsivity + scores.hyperactivity) / 4);
  }
  const values = source.flatMap((row) => [row.attention, row.timing, row.impulsivity, row.hyperactivity]);
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function radarPoint(cx, cy, index, radius) {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / 5;
  return { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius };
}

/** Beş boyutlu performans radarı — PDF görseli. */
export function renderProfileRadar(scores, locale = "tr") {
  if (typeof document === "undefined") return null;
  const axes = (RADAR_AXES[locale] ?? RADAR_AXES.tr).map((axis) => ({
    ...axis,
    value: clampScore(scores[axis.key])
  }));
  const width = 920;
  const height = 820;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, width, height);

  // Merkez ve yarıçap: etiketler için eşit boşluk (üst/alt/yan)
  const cx = width / 2;
  const cy = height / 2;
  const radius = 200;

  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 5; i += 1) {
    const outer = radarPoint(cx, cy, i, radius);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(outer.x, outer.y);
    ctx.stroke();
  }

  for (const step of [0.25, 0.5, 0.75, 1]) {
    ctx.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const point = radarPoint(cx, cy, i, radius * step);
      if (i === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    }
    ctx.closePath();
    ctx.strokeStyle = step === 1 ? "#94a3b8" : "#e2e8f0";
    ctx.lineWidth = step === 1 ? 2 : 1.25;
    ctx.stroke();
  }

  ctx.beginPath();
  axes.forEach((axis, index) => {
    const point = radarPoint(cx, cy, index, radius * (axis.value / 100));
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.closePath();
  ctx.fillStyle = "rgba(37, 99, 235, 0.62)";
  ctx.fill();
  ctx.strokeStyle = "#1d4ed8";
  ctx.lineWidth = 3.5;
  ctx.stroke();

  axes.forEach((axis, index) => {
    const point = radarPoint(cx, cy, index, radius * (axis.value / 100));
    ctx.beginPath();
    ctx.arc(point.x, point.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#1e3a8a";
    ctx.fill();
  });

  // Harf + skor + isim dışarıda (yüksek skorlarda nokta üstündeki rakam harfle çakışmasın)
  axes.forEach((axis, index) => {
    const point = radarPoint(cx, cy, index, radius + 88);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = axis.color;
    ctx.font = "800 26px sans-serif";
    ctx.fillText(axis.code, point.x, point.y - 28);
    ctx.fillStyle = "#0f172a";
    ctx.font = "800 20px sans-serif";
    ctx.fillText(String(Math.round(axis.value)), point.x, point.y - 4);
    ctx.fillStyle = axis.color;
    ctx.font = "700 13px sans-serif";
    axis.lines.forEach((line, lineIndex) => {
      ctx.fillText(line, point.x, point.y + 16 + lineIndex * 15);
    });
  });

  return canvas.toDataURL("image/png");
}

function shortPhaseChartLabel(row) {
  const time = String(row.label || "").match(/(\d+[–-]\d+\s*dk)/i);
  const timeStr = time ? time[1].replace(/\s+/g, " ") : "";
  if (row.axisLabel && timeStr) return [row.axisLabel, timeStr];
  if (timeStr) return timeStr;
  if (row.axisLabel) return row.axisLabel;
  const s = String(row.label || "").replace(/^[^—]+—\s*/, "").trim();
  return s.length > 16 ? `${s.slice(0, 14)}…` : s;
}

/** Katılımcı serisinde faz skorlarını yaz — üstte efsane/başlıkla çakışmasın. */
function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Katılımcı puanları: her noktanın üstünde beyaz etiket kutusu (çizgilerle çakışmaz). */
function participantScoreLabelPlugin(datasetIndex = 3, color = INK) {
  return {
    id: "participantScoreLabels",
    afterDatasetsDraw(chart) {
      const meta = chart.getDatasetMeta(datasetIndex);
      if (!meta?.data?.length) return;
      const ds = chart.data.datasets[datasetIndex];
      const ctx = chart.ctx;
      const area = chart.chartArea;
      ctx.save();
      ctx.font = `700 11px ${CHART_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      meta.data.forEach((pt, i) => {
        const v = ds.data[i];
        if (v == null || Number.isNaN(Number(v))) return;
        const text = String(Math.round(Number(v)));
        const w = ctx.measureText(text).width + 12;
        const h = 17;
        let x = pt.x;
        if (area) x = Math.min(Math.max(x, area.left + w / 2), area.right - w / 2);
        const y = pt.y - 12 - h / 2;
        roundRectPath(ctx, x - w / 2, y - h / 2, w, h, 4);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.fillText(text, x, y + 0.5);
      });
      ctx.restore();
    }
  };
}

const LEGEND_LABELS = {
  usePointStyle: true,
  pointStyle: "circle",
  boxWidth: 7,
  boxHeight: 7,
  padding: 14,
  color: INK_SOFT,
  font: { size: 10, weight: "600", family: CHART_FONT }
};

/** Tek endeks — tüm profil fazları, norm bandı + katılımcı (V4 skorları). */
export function renderIndexPhaseChart(phaseRows, profileKey, indexKey, locale = "tr", overallScore = null) {
  const INDEX_META = indexMeta(locale);
  const meta = INDEX_META[indexKey];
  const CL = getReportPdfStrings(locale).technical?.chartLabels ?? {};
  if (!phaseRows.length) return null;

  const n = phaseRows.length;
  const chartW = Math.min(540, 400 + n * 12);
  const chartH = 290;

  const labels = phaseRows.map(shortPhaseChartLabel);
  const userData = phaseRows.map((r) => r[meta.field]);
  const normMeans = [];
  const normLows = [];
  const normHighs = [];

  phaseRows.forEach((row) => {
    const pk = row.phaseKey ?? "temel1";
    const b = normBand(profileKey, pk, indexKey);
    normMeans.push(b.mean);
    normLows.push(b.low);
    normHighs.push(b.high);
  });

  const overallLabel =
    overallScore != null && !Number.isNaN(Number(overallScore))
      ? `${CL.participant ?? "Katılımcı"} · genel ${Math.round(Number(overallScore))}`
      : CL.participant ?? "Katılımcı";

  return renderChart({
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: CL.normLow ?? "Norm lower",
          data: normLows,
          borderWidth: 0,
          pointRadius: 0,
          tension: 0.35
        },
        {
          label: CL.normBand ?? "Norm band",
          data: normHighs,
          backgroundColor: "rgba(148, 163, 184, 0.16)",
          borderWidth: 0,
          pointRadius: 0,
          fill: "-1",
          tension: 0.35
        },
        {
          label: CL.normRef ?? "Normative reference",
          data: normMeans,
          borderColor: "#a3b1c2",
          borderWidth: 1.25,
          borderDash: [5, 4],
          pointRadius: 2.5,
          pointBackgroundColor: "#a3b1c2",
          pointBorderWidth: 0,
          fill: false,
          tension: 0.35
        },
        {
          label: overallLabel,
          data: userData,
          borderColor: meta.color,
          backgroundColor: meta.color,
          borderWidth: 2.75,
          borderDash: [],
          pointRadius: 5,
          pointHoverRadius: 5,
          pointStyle: "circle",
          pointBorderColor: "#ffffff",
          pointBorderWidth: 2,
          fill: false,
          tension: 0.35
        }
      ]
    },
    options: {
      layout: { padding: { top: 34, right: 22, bottom: 10, left: 12 } },
      scales: {
        y: chartYScale(20),
        x: chartXScale()
      },
      plugins: {
        legend: {
          display: overallScore != null,
          position: "bottom",
          align: "center",
          labels: { ...LEGEND_LABELS, filter: (item) => item.datasetIndex === 3 }
        },
        title: { display: false }
      }
    },
    plugins: [participantScoreLabelPlugin(3, meta.color)]
  }, chartW, chartH);
}

/** Dört endeks — profil fazları (8–9 nokta). */
export function renderCombinedPhaseChart(phaseSeries, profileKey, locale = "tr") {
  if (!phaseSeries.length) return null;
  const INDEX_META = indexMeta(locale);
  const pdf = getReportPdfStrings(locale);
  const labels = phaseSeries.map(shortPhaseChartLabel);

  const datasets = Object.entries(COMBINED_COLORS).map(([key, color]) => {
    const meta = INDEX_META[key];
    return {
      label: meta.title,
      data: phaseSeries.map((p) => p[key]),
      borderColor: color,
      backgroundColor: color,
      borderWidth: 2.5,
      pointRadius: 4.5,
      pointStyle: "circle",
      pointBorderColor: "#ffffff",
      pointBorderWidth: 1.5,
      pointHoverRadius: 4.5,
      tension: 0.3,
      borderDash: meta.borderDash || []
    };
  });

  return renderChart(
    {
      type: "line",
      data: { labels, datasets },
      options: {
        layout: { padding: { top: 16, right: 22, bottom: 10, left: 12 } },
        scales: {
          y: chartYScale(10),
          x: chartXScale()
        },
        plugins: {
          legend: {
            display: true,
            position: "bottom",
            align: "center",
            labels: LEGEND_LABELS
          },
          title: {
            display: true,
            text: pdf.chartCombinedTitle,
            align: "start",
            font: { size: 12, weight: "600", family: CHART_FONT },
            color: INK,
            padding: { top: 2, bottom: 12 }
          }
        }
      }
    },
    540,
    300
  );
}

/**
 * PDF için tüm rapor grafikleri.
 * @returns {Promise<{ attention, timing, impulsivity, hyperactivity, combined, timeline? }>}
 */
export async function buildReportChartImages(logs, profile, age = null, pressTimeline = [], locale = "tr") {
  const profileKey = profile.key ?? "adult";
  const phaseRows = getReportPhaseChartScores(logs, profile, age, pressTimeline, locale);
  const phaseSeries = phaseRows;
  // Radar A/T/I/H = PDF skor kutuları ile aynı motor (V6 tempolu test → V6, eski → V4)
  const metrics = computeReportDetailedMetrics(logs, profile.lateResponseMs, { pressTimeline, age, locale }, age, profile);
  const scores = getScores(metrics);
  const radarScores = {
    ...scores,
    distractor: distractorResistanceScore(phaseRows, scores)
  };

  return {
    radar: renderProfileRadar(radarScores, locale),
    attention: renderIndexPhaseChart(phaseRows, profileKey, "attention", locale, scores.attention),
    timing: renderIndexPhaseChart(phaseRows, profileKey, "timing", locale, scores.timing),
    impulsivity: renderIndexPhaseChart(phaseRows, profileKey, "impulsivity", locale, scores.impulsivity),
    hyperactivity: renderIndexPhaseChart(phaseRows, profileKey, "hyperactivity", locale, scores.hyperactivity),
    combined: renderCombinedPhaseChart(phaseSeries, profileKey, locale)
  };
}
