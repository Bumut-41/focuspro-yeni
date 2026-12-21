import { useCallback, useMemo, useState } from "react";
import { getProfileForSession, scenarioDisplayName } from "../profiles.js";
import { computeV4V5V6, V6_LATE_MS } from "../metricsV6.js";
import { downloadV6ExperimentalReport } from "../lib/downloadPilotReports.js";
import { downloadTableCsv } from "../lib/csvDownload.js";
import { fetchAdminPressTimeline, fetchSessionDetail } from "../services/sessions.js";
import { Alert, Button, Card, CardHeader, Stack } from "./ui.jsx";

const BAND_LABEL = { child_6_9: "6–9", child_10_12: "10–12", teen: "13–17", adult: "18+" };

function sc(v) {
  return v == null || Number.isNaN(Number(v)) ? "—" : Math.round(Number(v));
}

function mean(list) {
  const xs = list.filter((v) => v != null && !Number.isNaN(Number(v))).map(Number);
  return xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : "—";
}

function pack(m) {
  return {
    A: m.attentionScore,
    T: m.speedScore,
    I: m.impulseScore,
    H: m.consistencyScore,
    G: m.overallScore,
    late: m.behaviors?.late ?? null,
    hits: m.behaviors?.hits ?? null
  };
}

/**
 * Dahili V6 paneli — V4 (canlı) · V5 · V6 yan yana. Kullanıcı raporuna bağlanmaz.
 * V6 = V5 hesabı + yaş/tempo geç yanıt eşikleri (src/metricsV6.js).
 */
export function V6PilotComparisonPanel({ sessions = [], dateLocale = "tr-TR" }) {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [limit, setLimit] = useState(20);
  const [onlyV6Tempo, setOnlyV6Tempo] = useState(false);
  const [pdfBusyId, setPdfBusyId] = useState(null);

  const candidates = useMemo(() => {
    const list = Array.isArray(sessions) ? sessions : [];
    const filtered = onlyV6Tempo
      ? list.filter((s) => String(s.metrics?.scenarioVersion ?? "").startsWith("v6"))
      : list;
    return filtered.slice(0, Math.max(1, Number(limit) || 20));
  }, [sessions, limit, onlyV6Tempo]);

  const load = useCallback(async () => {
    if (!candidates.length) {
      setMsg("Karşılaştırılacak oturum yok.");
      return;
    }
    setBusy(true);
    setMsg("");
    setRows([]);
    const out = [];
    try {
      for (const s of candidates) {
        try {
          const [detail, timeline] = await Promise.all([
            fetchSessionDetail(s.id),
            fetchAdminPressTimeline(s.id).catch(() => [])
          ]);
          if (!detail?.logs?.length) {
            out.push({ id: s.id, name: s.participant_name || "—", error: "logs yok" });
            continue;
          }
          const profile = getProfileForSession({ ...s, ...detail });
          const age = detail.participant_age ?? s.participant_age ?? null;
          const r = computeV4V5V6(detail.logs, profile.lateResponseMs, timeline ?? [], age, profile);
          out.push({
            id: s.id,
            name: detail.participant_name || s.participant_name || "—",
            createdAt: detail.created_at || s.created_at,
            age,
            band: r.v6.v6Band,
            tempo: scenarioDisplayName(profile.scenarioVersion),
            trials: detail.logs.length,
            v4: pack(r.v4),
            v5: pack(r.v5),
            v6: pack(r.v6)
          });
        } catch (e) {
          out.push({ id: s.id, name: s.participant_name || "—", error: e?.message || "hesaplama hatası" });
        }
      }
      setRows(out);
      setMsg(`${out.filter((r) => !r.error).length} oturum V4 · V5 · V6 hesaplandı (deneysel).`);
    } finally {
      setBusy(false);
    }
  }, [candidates]);

  const ok = rows.filter((r) => !r.error);

  const summary = useMemo(() => {
    const groups = {
      V6: ok.filter((r) => r.tempo === "V6"),
      "V6 (ilk, 16–21 Ara)": ok.filter((r) => r.tempo === "V6 (ilk, 16–21 Ara)"),
      V5: ok.filter((r) => r.tempo === "V5")
    };
    return Object.entries(groups)
      .filter(([, list]) => list.length)
      .map(([tempo, list]) => ({
        tempo,
        n: list.length,
        lines: ["v4", "v5", "v6"].map((v) => ({
          v: v.toUpperCase(),
          A: mean(list.map((r) => r[v].A)),
          T: mean(list.map((r) => r[v].T)),
          I: mean(list.map((r) => r[v].I)),
          H: mean(list.map((r) => r[v].H)),
          G: mean(list.map((r) => r[v].G)),
          late: mean(list.map((r) => r[v].late))
        }))
      }));
  }, [ok]);

  const exportCsv = useCallback(() => {
    const headers = [
      "Katılımcı",
      "Tarih",
      "Yaş",
      "Yaş bandı",
      "Test temposu",
      "Deneme sayısı",
      ...["V4", "V5", "V6"].flatMap((v) => [`${v} A`, `${v} T`, `${v} I`, `${v} H`, `${v} Genel`, `${v} Geç`])
    ];
    const data = ok.map((r) => [
      r.name,
      r.createdAt ? new Date(r.createdAt).toLocaleString(dateLocale) : "",
      r.age ?? "",
      BAND_LABEL[r.band] ?? r.band,
      r.tempo,
      r.trials,
      ...["v4", "v5", "v6"].flatMap((v) => [r[v].A, r[v].T, r[v].I, r[v].H, r[v].G, r[v].late].map((x) => sc(x)))
    ]);
    downloadTableCsv("focusprolab-v4-v5-v6", headers, data);
  }, [ok, dateLocale]);

  const downloadPdf = useCallback(async (row) => {
    setPdfBusyId(row.id);
    setMsg("");
    try {
      const [detail, timeline] = await Promise.all([
        fetchSessionDetail(row.id),
        fetchAdminPressTimeline(row.id).catch(() => [])
      ]);
      const profile = getProfileForSession(detail);
      await downloadV6ExperimentalReport({
        participant: {
          name: detail.participant_name,
          age: detail.participant_age,
          birthDate: detail.participant_birth_date,
          gender: detail.participant_gender
        },
        profile,
        logs: detail.logs,
        target: detail.target,
        pressTimeline: timeline ?? [],
        locale: "tr"
      });
      setMsg(`${row.name}: V6 deneysel PDF indirildi (asıl rapor: V6 tempolu testlerde V6, eski testlerde V4).`);
    } catch (e) {
      setMsg(e?.message || "V6 PDF indirme başarısız");
    } finally {
      setPdfBusyId(null);
    }
  }, []);

  return (
    <Card>
      <CardHeader
        title="V4 · V5 · V6 karşılaştırma"
        description="Asıl rapor: V6 tempolu testlerde V6, daha eski testlerde V4. V6 = V5 hesabı + yaş ve tempoya göre geç yanıt eşikleri. Klinik norm / tanı eşiği henüz yok."
        action={
          <Stack gap={8} wrap>
            <label style={{ fontSize: "0.8125rem", display: "flex", alignItems: "center", gap: 6 }}>
              İlk N oturum
              <input
                type="number"
                min={1}
                max={100}
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value) || 20)}
                style={{ width: 56 }}
              />
            </label>
            <label style={{ fontSize: "0.8125rem", display: "flex", alignItems: "center", gap: 6 }}>
              <input type="checkbox" checked={onlyV6Tempo} onChange={(e) => setOnlyV6Tempo(e.target.checked)} />
              Yalnızca V6 tempolu testler
            </label>
            <Button type="button" variant="primary" size="sm" disabled={busy || !candidates.length} onClick={load}>
              {busy ? "Hesaplanıyor…" : `V4 · V5 · V6 hesapla (${candidates.length})`}
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={!ok.length} onClick={exportCsv}>
              CSV indir
            </Button>
          </Stack>
        }
      />

      <details style={{ margin: "0 0 12px", fontSize: "0.8125rem", color: "var(--fp-text-muted)" }}>
        <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--fp-text)" }}>V6 kuralları</summary>
        <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
          <li>
            <strong>Geç yanıt eşiği (yavaş / orta / hızlı):</strong>{" "}
            {Object.entries(V6_LATE_MS)
              .map(([k, t]) => `${BAND_LABEL[k]}: ${t.slow}/${t.medium}/${t.fast}`)
              .join(" · ")}{" "}
            ms
          </li>
          <li>A / I / H: V5 ile aynı hesap. Geç yanıt ihmal sayılmaz → yalnızca T etkilenir.</li>
          <li>
            "Test temposu" sütunu testin gerçekte hangi tempoyla alındığını gösterir. V6 eşikleri V6 tempo için
            tasarlandı; V5 tempolu eski testlerde yorum dikkatli yapılmalı.
          </li>
        </ul>
      </details>

      {msg && <Alert variant="info">{msg}</Alert>}

      {summary.length > 0 && (
        <div
          style={{
            marginBottom: 12,
            padding: "10px 12px",
            background: "var(--fp-surface-2, #f8fafc)",
            borderRadius: 8,
            fontSize: "0.8125rem"
          }}
        >
          {summary.map((g) => (
            <div key={g.tempo} style={{ marginBottom: 8 }}>
              <strong>
                {g.tempo} tempolu testler — ortalama (n={g.n})
              </strong>
              <table className="fp-table" style={{ marginTop: 4, fontSize: "0.75rem" }}>
                <thead>
                  <tr>
                    <th align="left">Puanlama</th>
                    <th>A</th>
                    <th>T</th>
                    <th>I</th>
                    <th>H</th>
                    <th>Genel</th>
                    <th>Geç sayısı</th>
                  </tr>
                </thead>
                <tbody>
                  {g.lines.map((l) => (
                    <tr key={l.v}>
                      <td>{l.v}</td>
                      <td align="center">{l.A}</td>
                      <td align="center">{l.T}</td>
                      <td align="center">{l.I}</td>
                      <td align="center">{l.H}</td>
                      <td align="center">{l.G}</td>
                      <td align="center">{l.late}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {rows.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table className="fp-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.75rem" }}>
            <thead>
              <tr>
                <th align="left">Katılımcı</th>
                <th>Yaş</th>
                <th>Tempo</th>
                <th>A 4/5/6</th>
                <th>T 4/5/6</th>
                <th>I 4/5/6</th>
                <th>H 4/5/6</th>
                <th>Genel 4/5/6</th>
                <th>Geç 4/6</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) =>
                r.error ? (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td colSpan={9} style={{ color: "var(--fp-danger, #dc2626)" }}>
                      {r.error}
                    </td>
                  </tr>
                ) : (
                  <tr key={r.id}>
                    <td>
                      {r.name}
                      <div style={{ color: "var(--fp-text-muted)", fontSize: "0.6875rem" }}>
                        {r.createdAt ? new Date(r.createdAt).toLocaleDateString(dateLocale) : ""}
                      </div>
                    </td>
                    <td align="center">
                      {r.age ?? "—"} <span style={{ color: "var(--fp-text-muted)" }}>({BAND_LABEL[r.band]})</span>
                    </td>
                    <td align="center" style={{ fontWeight: 600, color: r.tempo.startsWith("V6") ? "#15803d" : "#b45309" }}>
                      {r.tempo}
                    </td>
                    {["A", "T", "I", "H", "G"].map((k) => (
                      <td key={k} align="center">
                        {sc(r.v4[k])} / {sc(r.v5[k])} / <strong>{sc(r.v6[k])}</strong>
                      </td>
                    ))}
                    <td align="center">
                      {sc(r.v4.late)} / <strong>{sc(r.v6.late)}</strong>
                    </td>
                    <td>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={pdfBusyId === r.id}
                        onClick={() => downloadPdf(r)}
                      >
                        {pdfBusyId === r.id ? "…" : "V6 PDF"}
                      </Button>
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
