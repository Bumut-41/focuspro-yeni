import { Fragment, useCallback, useMemo, useState } from "react";
import { getProfileForSession } from "../profiles.js";
import {
  aggregateV5PilotReport,
  buildV4V5Comparison,
  formatDelta,
  formatScoreCell
} from "../scoreComparisonV5.js";
import { downloadV5ExperimentalReport } from "../lib/downloadPilotReports.js";
import { fetchAdminPressTimeline, fetchSessionDetail } from "../services/sessions.js";
import { Alert, Button, Card, CardHeader, Stack } from "./ui.jsx";

function cell(v) {
  return formatScoreCell(v);
}

function fmt(v, d = 1) {
  if (v == null || Number.isNaN(v)) return "—";
  return Number(v).toFixed(d);
}

/**
 * Dahili V5 pilot paneli — kullanıcı raporuna bağlanmaz.
 * V4 kayıtlı / canlı skor değişmez.
 */
export function V5PilotComparisonPanel({ sessions = [], dateLocale = "tr-TR" }) {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [limit, setLimit] = useState(14);
  const [expandedId, setExpandedId] = useState(null);
  const [pdfBusyId, setPdfBusyId] = useState(null);

  const candidates = useMemo(() => {
    const list = Array.isArray(sessions) ? sessions : [];
    return list.slice(0, Math.max(1, Number(limit) || 14));
  }, [sessions, limit]);

  const downloadV5Pdf = useCallback(async (row) => {
    if (!row?.id) return;
    setPdfBusyId(row.id);
    setMsg("");
    try {
      const [detail, timeline] = await Promise.all([
        fetchSessionDetail(row.id),
        fetchAdminPressTimeline(row.id).catch(() => [])
      ]);
      if (!detail?.logs?.length) throw new Error("logs yok");
      const profile = getProfileForSession({ ...detail, profile_key: detail.profile_key ?? row.profileKey ?? "adult" });
      await downloadV5ExperimentalReport({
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
      setMsg(`${row.name}: V5 deneysel PDF indirildi (asıl rapor: V6 tempolu testlerde V6, eski testlerde V4).`);
    } catch (e) {
      setMsg(e?.message || "V5 PDF indirme başarısız");
    } finally {
      setPdfBusyId(null);
    }
  }, []);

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
          const profile = getProfileForSession({ ...s, ...detail, profile_key: detail.profile_key ?? s.profile_key ?? "adult" });
          const lateMs = profile.lateResponseMs;
          const age = detail.participant_age ?? s.participant_age ?? null;
          const cmp = buildV4V5Comparison(detail.logs, lateMs, age, timeline ?? [], profile);
          out.push({
            id: s.id,
            name: detail.participant_name || s.participant_name || "—",
            createdAt: detail.created_at || s.created_at,
            profileKey: detail.profile_key || s.profile_key,
            age,
            ...cmp
          });
        } catch (e) {
          out.push({
            id: s.id,
            name: s.participant_name || "—",
            error: e?.message || "hesaplama hatası"
          });
        }
      }
      setRows(out);
      setMsg(`${out.filter((r) => !r.error).length} oturum V4↔V5 karşılaştırıldı (deneysel).`);
    } finally {
      setBusy(false);
    }
  }, [candidates]);

  const pilot = useMemo(() => aggregateV5PilotReport(rows), [rows]);

  return (
    <Card>
      <CardHeader
        title="V5 pilot karşılaştırma (deneysel — canlı skor değil)"
        description="V4 algoritması ve kayıtlı sonuçlar değişmez. V5 yalnızca bu panelde yeniden hesaplanır. Klinik norm / tanı eşiği yok."
        action={
          <Stack gap={8} wrap>
            <label style={{ fontSize: "0.8125rem", display: "flex", alignItems: "center", gap: 6 }}>
              İlk N oturum
              <input
                type="number"
                min={1}
                max={50}
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value) || 14)}
                style={{ width: 56 }}
              />
            </label>
            <Button type="button" variant="primary" size="sm" disabled={busy || !candidates.length} onClick={load}>
              {busy ? "Hesaplanıyor…" : `V4↔V5 karşılaştır (${candidates.length})`}
            </Button>
          </Stack>
        }
      />

      <details style={{ margin: "0 0 12px", fontSize: "0.8125rem", color: "var(--fp-text-muted)" }}>
        <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--fp-text)" }}>V5 pilot kuralları</summary>
        <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
          <li>
            <strong>T:</strong> Yetişkin tempo geç eşiği yavaş 700 / orta 650 / hızlı 600 ms. Geç → ihmal sayılmaz; A/I
            ihmal/FA sayımı değişmez.
          </li>
          <li>
            <strong>A:</strong> Yakalama %65 + sürdürülmüş (ikinci yarı fazlalığı) %20 + hızlı tempo fazlalığı %15 —
            ağırlıklar kilitli değil.
          </li>
          <li>
            <strong>H:</strong> Boş ekran %60 + çoklu %40 ayrı puan; birinin temiz olması diğerini maskelemez. Ölçekler
            kilitli değil.
          </li>
          <li>
            <strong>I:</strong> V4 ile aynı (yanlış alarm).
          </li>
        </ul>
      </details>

      {msg && <Alert variant="info">{msg}</Alert>}

      {rows.length > 0 && pilot.n > 0 && (
        <div
          style={{
            marginBottom: 12,
            padding: "10px 12px",
            background: "var(--fp-surface-2, #f8fafc)",
            borderRadius: 8,
            fontSize: "0.8125rem"
          }}
        >
          <strong>Kohort özeti (n={pilot.n}) — tavan / dağılım / sıralama</strong>
          <div style={{ marginTop: 6, display: "grid", gap: 4 }}>
            <div>
              Genel tavan (≥100): V4 {pilot.ceiling.overallV4_100} · V5 {pilot.ceiling.overallV5_100} — (≥95): V4{" "}
              {pilot.ceiling.overallV4_95} · V5 {pilot.ceiling.overallV5_95}
            </div>
            <div>
              A tavan (≥100): V4 {pilot.ceiling.attentionV4_100} · V5 {pilot.ceiling.attentionV5_100}
            </div>
            <div>
              Genel ort: V4 {fmt(pilot.distribution.overall.v4.mean)} · V5 {fmt(pilot.distribution.overall.v5.mean)} · T
              ort: V4 {fmt(pilot.distribution.timing.v4.mean)} · V5 {fmt(pilot.distribution.timing.v5.mean)}
            </div>
            <div>
              A P25/P50/P75 — V4 {fmt(pilot.distribution.attention.v4.p25)}/{fmt(pilot.distribution.attention.v4.p50)}/
              {fmt(pilot.distribution.attention.v4.p75)} · V5 {fmt(pilot.distribution.attention.v5.p25)}/
              {fmt(pilot.distribution.attention.v5.p50)}/{fmt(pilot.distribution.attention.v5.p75)}
            </div>
            <div style={{ color: pilot.invariantOk ? "var(--fp-success, #15803d)" : "var(--fp-danger, #dc2626)" }}>
              A/I değişmezlik (ihmal & FA): {pilot.invariantOk ? "PASS" : `FAIL (${pilot.invariantFailures.length})`}
            </div>
            <div style={{ color: "var(--fp-text-muted)", fontSize: "0.75rem" }}>{pilot.note}</div>
          </div>

          {pilot.rankChanges?.length > 0 && (
            <details style={{ marginTop: 8 }}>
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>Genel skor sıralama değişimi</summary>
              <table className="fp-table" style={{ width: "100%", marginTop: 6, fontSize: "0.75rem" }}>
                <thead>
                  <tr>
                    <th align="left">Katılımcı</th>
                    <th>Sıra V4</th>
                    <th>Sıra V5</th>
                    <th>Δ sıra</th>
                    <th>G V4</th>
                    <th>G V5</th>
                  </tr>
                </thead>
                <tbody>
                  {pilot.rankChanges.map((r) => (
                    <tr key={r.id}>
                      <td>{r.name}</td>
                      <td align="center">{r.rankV4 ?? "—"}</td>
                      <td align="center">{r.rankV5 ?? "—"}</td>
                      <td align="center">{formatDelta(r.rankDelta)}</td>
                      <td align="center">{cell(r.overallV4)}</td>
                      <td align="center">{cell(r.overallV5)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
        </div>
      )}

      {rows.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table className="fp-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.75rem" }}>
            <thead>
              <tr>
                <th align="left">Katılımcı</th>
                <th>A4</th>
                <th>A5</th>
                <th>ΔA</th>
                <th>T4</th>
                <th>T5</th>
                <th>ΔT</th>
                <th>Geç4</th>
                <th>Geç5</th>
                <th>I4</th>
                <th>I5</th>
                <th>H4</th>
                <th>H5</th>
                <th>G4</th>
                <th>G5</th>
                <th>ΔG</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                if (r.error) {
                  return (
                    <tr key={r.id}>
                      <td colSpan={17} style={{ color: "var(--fp-danger, #dc2626)" }}>
                        {r.name}: {r.error}
                      </td>
                    </tr>
                  );
                }
                const open = expandedId === r.id;
                return (
                  <Fragment key={r.id}>
                    <tr>
                      <td>
                        <div style={{ fontWeight: 600 }}>{r.name}</div>
                        <div style={{ color: "var(--fp-text-muted)", fontSize: "0.7rem" }}>
                          {r.age != null ? `yaş ${r.age}` : "—"}
                          {r.profileKey ? ` · ${r.profileKey}` : ""}
                          {r.createdAt
                            ? ` · ${new Date(r.createdAt).toLocaleDateString(dateLocale)}`
                            : ""}
                        </div>
                      </td>
                      <td align="center">{cell(r.v4.attention)}</td>
                      <td align="center">{cell(r.v5.attention)}</td>
                      <td align="center">{formatDelta(r.delta.attention)}</td>
                      <td align="center">{cell(r.v4.timing)}</td>
                      <td align="center">{cell(r.v5.timing)}</td>
                      <td align="center">{formatDelta(r.delta.timing)}</td>
                      <td align="center">{r.counts.v4.late ?? "—"}</td>
                      <td align="center">{r.counts.v5.late ?? "—"}</td>
                      <td align="center">{cell(r.v4.impulsivity)}</td>
                      <td align="center">{cell(r.v5.impulsivity)}</td>
                      <td align="center">{cell(r.v4.hyperactivity)}</td>
                      <td align="center">{cell(r.v5.hyperactivity)}</td>
                      <td align="center" style={{ fontWeight: 700 }}>
                        {cell(r.v4.overall)}
                      </td>
                      <td align="center" style={{ fontWeight: 700 }}>
                        {cell(r.v5.overall)}
                      </td>
                      <td align="center">{formatDelta(r.delta.overall)}</td>
                      <td>
                        <Stack gap={4} wrap>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => setExpandedId(open ? null : r.id)}
                          >
                            {open ? "Gizle" : "Denetim"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            disabled={busy || pdfBusyId === r.id}
                            title="V5 deneysel PDF — danışana gönderme"
                            onClick={() => downloadV5Pdf(r)}
                          >
                            {pdfBusyId === r.id ? "…" : "V5 PDF"}
                          </Button>
                        </Stack>
                      </td>
                    </tr>
                    {open && (
                      <tr>
                        <td colSpan={17} style={{ background: "var(--fp-surface-2, #f8fafc)", fontSize: "0.75rem" }}>
                          <div style={{ display: "grid", gap: 8, padding: "8px 4px" }}>
                            <div>
                              <strong>A bileşenleri:</strong> yakalama {r.attentionParts?.capture} · sürdürülmüş{" "}
                              {r.attentionParts?.sustained} · hızlı {r.attentionParts?.fastTempo} → A5{" "}
                              {r.v5.attention}
                              {r.attentionParts?.excessSustained != null
                                ? ` · fazla sürdürülmüş ihmal %${r.attentionParts.excessSustained}`
                                : ""}
                              {r.attentionParts?.excessFast != null
                                ? ` · fazla hızlı ihmal %${r.attentionParts.excessFast}`
                                : ""}
                            </div>
                            <div>
                              <strong>H bileşenleri:</strong> boş {r.hyperParts?.idleScore} (basış{" "}
                              {r.hyperParts?.idlePresses}, deneme {r.hyperParts?.idleTrialCount}) · çoklu{" "}
                              {r.hyperParts?.multiScore} (deneme {r.hyperParts?.multiTrials}, basış{" "}
                              {r.hyperParts?.multiPresses}) → H5 {r.v5.hyperactivity}
                            </div>
                            <div>
                              <strong>Sınıflandırma:</strong> hit→geç {r.classificationSummary?.flippedHitToLate ?? 0} ·
                              geç→hit {r.classificationSummary?.flippedLateToHit ?? 0} · ihmal V4/V5{" "}
                              {r.aInvariant?.omissionsV4}/{r.aInvariant?.omissionsV5} · FA{" "}
                              {r.aInvariant?.falseAlarmsV4}/{r.aInvariant?.falseAlarmsV5}
                            </div>
                            <div>
                              <strong>Gerekçeler:</strong>
                              <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                                {(r.reasons || []).map((x, i) => (
                                  <li key={i}>
                                    [{x.index}] {x.text}
                                  </li>
                                ))}
                              </ul>
                            </div>
                            {(r.classificationEvents || []).some((e) => e.reclassified) && (
                              <details>
                                <summary style={{ cursor: "pointer" }}>
                                  Yeniden sınıflanan hedef olaylar (
                                  {r.classificationEvents.filter((e) => e.reclassified).length})
                                </summary>
                                <table className="fp-table" style={{ width: "100%", marginTop: 6 }}>
                                  <thead>
                                    <tr>
                                      <th>#</th>
                                      <th>Tempo</th>
                                      <th>RT</th>
                                      <th>V4 eşik</th>
                                      <th>V5 eşik</th>
                                      <th>V4</th>
                                      <th>V5</th>
                                      <th>Not</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {r.classificationEvents
                                      .filter((e) => e.reclassified)
                                      .map((e, i) => (
                                        <tr key={i}>
                                          <td>{e.trialNumber ?? "—"}</td>
                                          <td>{e.tempo ?? "—"}</td>
                                          <td>{e.reactionTime ?? "—"}</td>
                                          <td>{e.v4LateMs}</td>
                                          <td>{e.v5LateMs}</td>
                                          <td>{e.v4Class}</td>
                                          <td>{e.v5Class}</td>
                                          <td>{e.note}</td>
                                        </tr>
                                      ))}
                                  </tbody>
                                </table>
                              </details>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
