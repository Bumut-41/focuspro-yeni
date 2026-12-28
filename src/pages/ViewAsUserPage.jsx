import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { useLocale } from "../i18n/LocaleContext.jsx";
import { profileLabel } from "../i18n/index.js";
import { roleLabel } from "../lib/userRoles.js";
import { scenarioDisplayName } from "../profiles.js";
import { Alert, Button, Card, CardHeader, DataTable, EmptyState, Page } from "../components/ui.jsx";

/**
 * Süper admin — "Kullanıcının gözünden gör" (SALT OKUNUR, 24.12.2026).
 * Bu sayfa görüntülemeyi başlatır ve kullanıcının kendi /panel'ine yönlendirir; site o kullanıcı
 * girmiş gibi görünür (src/lib/viewAs.js — tüm yazmalar kapalı). Veri: admin_view_user(p_user).
 */

const INVITE_STATUS = {
  pending: "Bekliyor",
  accepted: "Başladı",
  completed: "Tamamlandı",
  expired: "Süresi doldu",
  cancelled: "İptal",
  revoked: "İptal"
};

const EMAIL_STATUS = { sent: "Gönderildi", failed: "Hata", error: "Hata", pending: "Bekliyor", skipped: "Gönderilmedi" };

function fmt(d, dateLocale, withTime = false) {
  if (!d) return "—";
  const x = new Date(d);
  return withTime ? x.toLocaleString(dateLocale) : x.toLocaleDateString(dateLocale);
}

export default function ViewAsUserPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { realIsSuperAdmin, realProfile, loading: authLoading, beginViewAs } = useAuth();
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!realIsSuperAdmin) return undefined;
    let alive = true;
    beginViewAs(id)
      .then((r) => {
        if (!alive) return;
        if (r === "ok") navigate("/panel", { replace: true });
        else if (r === "setup")
          setNote("Bu özellik için veritabanı güncellemesi gerekiyor: supabase/super-admin-view-user.sql dosyasını Supabase SQL Editor'da (yeniden) çalıştırın.");
        else if (r === "forbidden") setNote("Bu ekranı yalnızca süper admin görebilir.");
        else setNote("Kullanıcı bulunamadı.");
      })
      .catch((e) => alive && setNote(e?.message || "Kullanıcı bilgileri okunamadı."));
    return () => {
      alive = false;
    };
  }, [id, realIsSuperAdmin, beginViewAs, navigate]);

  if (authLoading || !realProfile) return <p className="fp-loading">Yükleniyor…</p>;
  if (!realIsSuperAdmin) {
    return (
      <Page>
        <Alert variant="error">Bu ekranı yalnızca süper admin görebilir.</Alert>
      </Page>
    );
  }
  return (
    <Page>
      {note ? <Alert variant="warning">{note}</Alert> : <p>Kullanıcının ekranı açılıyor…</p>}
      {note ? (
        <Button type="button" variant="secondary" onClick={() => navigate("/admin/kullanicilar")}>
          Kullanıcılara dön
        </Button>
      ) : null}
    </Page>
  );
}

/** Tüm sayfaların üstünde: görüntüleme şeridi + yönetici bilgisi çekmecesi. */
export function ViewAsBar() {
  const { isViewAs, viewAsData, endViewAs } = useAuth();
  const { dateLocale, locale } = useLocale();
  const navigate = useNavigate();
  const [showInfo, setShowInfo] = useState(false);
  if (!isViewAs || !viewAsData) return null;
  const p = viewAsData.profile ?? {};
  const close = () => {
    endViewAs();
    setShowInfo(false);
    navigate("/admin/kullanicilar");
  };
  return (
    <>
      <div className="fp-viewas-bar" role="status">
        <span>
          <strong>Kullanıcının gözünden görüntülüyorsunuz:</strong> {p.full_name ?? ""}
          {p.role ? ` · ${roleLabel(p.role, locale)}` : ""}
          {p.email ? ` · ${p.email}` : ""} — <em>salt okunur, işlemler kapalı</em>
        </span>
        <span className="fp-viewas-actions">
          <Button type="button" variant="ghost" size="sm" className="fp-viewas-infobtn" onClick={() => setShowInfo((v) => !v)}>
            {showInfo ? "Yönetici bilgisini gizle" : "Yönetici bilgisi"}
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={close}>
            Kapat
          </Button>
        </span>
      </div>
      {showInfo && <AdminInfo data={viewAsData} dateLocale={dateLocale} locale={locale} />}
    </>
  );
}

function TestsTable({ tests, dateLocale, locale }) {
  if (!tests.length) return <EmptyState title="Henüz test yok" />;
  return (
    <DataTable
      columns={[
        { label: "Tarih", render: (t) => fmt(t.created_at, dateLocale, true) },
        { label: "Katılımcı", render: (t) => `${t.participant_name ?? "—"}${t.participant_age ? ` (${t.participant_age})` : ""}` },
        { label: "Yaş grubu", render: (t) => profileLabel(t.profile_key, locale) },
        { label: "Test sürümü", render: (t) => scenarioDisplayName(t.scenario_version) },
        { label: "Rapor e-postası", render: (t) => (t.report_email_status ? `${EMAIL_STATUS[t.report_email_status] ?? t.report_email_status}${t.report_email_to ? ` · ${t.report_email_to}` : ""}` : "—") }
      ]}
      rows={tests}
      rowKey={(t) => t.id}
    />
  );
}

/* Kullanıcının görmediği, yalnızca süper admine gösterilen ek bilgi. */
function AdminInfo({ data, dateLocale, locale = "tr" }) {
  const p = data.profile;
  const history = data.credit_history ?? [];
  return (
    <Page wide>
      <Card className="fp-viewas-admininfo">
        <CardHeader title="Yönetici bilgisi" description="Bu bölüm kullanıcının ekranında yoktur; yalnızca size gösterilir." />
        <p style={{ margin: "0 0 12px" }}>
          Hesap açılışı: <strong>{fmt(p.created_at, dateLocale, true)}</strong> · Son giriş: <strong>{fmt(p.last_sign_in_at, dateLocale, true)}</strong>
        </p>
        {(data.tests ?? []).length > 0 && (
          <>
            <h4 style={{ margin: "8px 0" }}>Testler (rapor e-postası durumu ile)</h4>
            <TestsTable tests={data.tests} dateLocale={dateLocale} locale={locale} />
          </>
        )}
        <h4 style={{ margin: "16px 0 8px" }}>Test hakkı hareketleri (son 100)</h4>
        {history.length ? (
          <DataTable
            columns={[
              { label: "Tarih", render: (h) => fmt(h.created_at, dateLocale, true) },
              { label: "Değişim", render: (h) => (h.delta > 0 ? `+${h.delta}` : String(h.delta)) },
              { key: "reason", label: "Açıklama" }
            ]}
            rows={history}
            rowKey={(h) => h.id}
          />
        ) : (
          <p style={{ margin: 0, color: "var(--fp-text-secondary)" }}>Kayıt yok.</p>
        )}
      </Card>
    </Page>
  );
}
