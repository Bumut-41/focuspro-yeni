import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { useLocale } from "../i18n/LocaleContext.jsx";
import { profileLabel } from "../i18n/index.js";
import { roleLabel } from "../lib/userRoles.js";
import { scenarioDisplayName } from "../profiles.js";
import { fetchUserView } from "../services/viewAsUser.js";
import { IndividualPanel } from "../components/user-panel/IndividualPanel.jsx";
import { MyPurchasesPanel } from "../components/MyPurchasesPanel.jsx";
import { Alert, Badge, Button, Card, CardHeader, DataTable, EmptyState, Page } from "../components/ui.jsx";

/**
 * Süper admin — "Kullanıcının gözünden gör" (SALT OKUNUR, 24.12.2026).
 * Veri: supabase/super-admin-view-user.sql → admin_view_user(p_user).
 * Hiçbir işlem düğmesi yok; kullanıcının oturumuna / şifresine dokunulmaz.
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
  const { isSuperAdmin, loading: authLoading, profile: myProfile } = useAuth();
  const { dateLocale, locale } = useLocale();
  const [state, setState] = useState({ loading: true, data: null, note: "" });

  useEffect(() => {
    if (!isSuperAdmin) return undefined;
    let alive = true;
    setState({ loading: true, data: null, note: "" });
    fetchUserView(id)
      .then((r) => {
        if (!alive) return;
        if (r.setupMissing)
          setState({ loading: false, data: null, note: "Bu özellik için veritabanı kurulumu henüz yapılmadı: supabase/super-admin-view-user.sql dosyasını Supabase SQL Editor'da çalıştırın." });
        else if (r.forbidden) setState({ loading: false, data: null, note: "Bu ekranı yalnızca süper admin görebilir." });
        else if (r.notFound) setState({ loading: false, data: null, note: "Kullanıcı bulunamadı." });
        else setState({ loading: false, data: r.data, note: "" });
      })
      .catch((e) => alive && setState({ loading: false, data: null, note: e?.message || "Kullanıcı bilgileri okunamadı." }));
    return () => {
      alive = false;
    };
  }, [id, isSuperAdmin]);

  if (authLoading || !myProfile) return <p className="fp-loading">Yükleniyor…</p>;
  if (!isSuperAdmin) {
    return (
      <Page>
        <Alert variant="error">Bu ekranı yalnızca süper admin görebilir.</Alert>
      </Page>
    );
  }

  const data = state.data;
  const p = data?.profile;
  const close = () => navigate("/admin/kullanicilar");

  return (
    <>
      <div className="fp-viewas-bar" role="status">
        <span>
          <strong>Kullanıcının gözünden görüntülüyorsunuz:</strong> {p?.full_name ?? "…"}
          {p?.role ? ` · ${roleLabel(p.role, locale)}` : ""}
          {p?.email ? ` · ${p.email}` : ""} — <em>salt okunur, hiçbir şey değiştirilemez</em>
        </span>
        <Button type="button" variant="secondary" size="sm" onClick={close}>
          Kapat
        </Button>
      </div>

      <div className="fp-viewas-body">
        {state.loading ? (
          <Page>
            <p>Yükleniyor…</p>
          </Page>
        ) : state.note ? (
          <Page>
            <Alert variant="warning">{state.note}</Alert>
          </Page>
        ) : p?.role === "individual" ? (
          <IndividualPanel viewAs={data} />
        ) : (
          <SpecialistView data={data} dateLocale={dateLocale} locale={locale} />
        )}

        {data ? <AdminInfo data={data} dateLocale={dateLocale} /> : null}
      </div>
    </>
  );
}

/* Uzman / admin hesabı — panelde gördüğü bilgiler (salt okunur tablolar). */
function SpecialistView({ data, dateLocale, locale }) {
  const p = data.profile;
  const clients = data.clients ?? [];
  const invites = data.invites ?? [];
  const tests = data.tests ?? [];
  const isPsych = p.role === "psychologist";
  return (
    <Page wide>
      <Card>
        <CardHeader title={p.full_name} description="Kullanıcının kendi panelinde gördüğü bilgiler" action={<Badge variant="primary">{roleLabel(p.role, locale)}</Badge>} />
        <div className="fp-userpanel-stats">
          <div className="fp-userpanel-stat">
            <span className="fp-userpanel-stat-label">Test hakkı</span>
            <strong className="fp-userpanel-stat-value">{p.test_credits ?? 0}</strong>
          </div>
          <div className="fp-userpanel-stat">
            <span className="fp-userpanel-stat-label">Danışan</span>
            <strong className="fp-userpanel-stat-value">{clients.length}</strong>
          </div>
          <div className="fp-userpanel-stat">
            <span className="fp-userpanel-stat-label">Davet</span>
            <strong className="fp-userpanel-stat-value">{invites.length}</strong>
          </div>
          <div className="fp-userpanel-stat">
            <span className="fp-userpanel-stat-label">Test</span>
            <strong className="fp-userpanel-stat-value">{tests.length}</strong>
          </div>
        </div>
      </Card>

      {isPsych && (
        <Card>
          <CardHeader title={`Danışanlar (${clients.length})`} />
          {clients.length ? (
            <DataTable
              columns={[
                { key: "full_name", label: "Ad soyad" },
                { label: "Doğum tarihi", render: (c) => fmt(c.birth_date, dateLocale) },
                { label: "E-posta", render: (c) => c.email || "—" },
                { label: "Telefon", render: (c) => c.phone || "—" },
                { label: "Kayıt", render: (c) => fmt(c.created_at, dateLocale) }
              ]}
              rows={clients}
              rowKey={(c) => c.id}
            />
          ) : (
            <EmptyState title="Danışan yok" />
          )}
        </Card>
      )}

      {isPsych && (
        <Card>
          <CardHeader title={`Davetler (${invites.length})`} />
          {invites.length ? (
            <DataTable
              columns={[
                { label: "Tarih", render: (i) => fmt(i.created_at, dateLocale) },
                { label: "Alıcı", render: (i) => i.recipient_name || "—" },
                { label: "E-posta", render: (i) => i.recipient_email || "—" },
                { label: "Durum", render: (i) => INVITE_STATUS[i.status] ?? i.status },
                { label: "Son geçerlilik", render: (i) => fmt(i.expires_at, dateLocale) },
                { label: "Tamamlanma", render: (i) => fmt(i.completed_at, dateLocale) }
              ]}
              rows={invites}
              rowKey={(i) => i.id}
            />
          ) : (
            <EmptyState title="Davet yok" />
          )}
        </Card>
      )}

      <Card>
        <CardHeader title={`Testler (${tests.length})`} description="Bu hesabın kaydettiği testler" />
        <TestsTable tests={tests} dateLocale={dateLocale} locale={locale} />
      </Card>

      {isPsych && <MyPurchasesPanel viewRole="psychologist" viewRows={data.specialist_purchases ?? []} />}
    </Page>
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
function AdminInfo({ data, dateLocale }) {
  const p = data.profile;
  const history = data.credit_history ?? [];
  return (
    <Page wide>
      <Card className="fp-viewas-admininfo">
        <CardHeader title="Yönetici bilgisi" description="Bu bölüm kullanıcının ekranında yoktur; yalnızca size gösterilir." />
        <p style={{ margin: "0 0 12px" }}>
          Hesap açılışı: <strong>{fmt(p.created_at, dateLocale, true)}</strong> · Son giriş: <strong>{fmt(p.last_sign_in_at, dateLocale, true)}</strong>
        </p>
        {p.role === "individual" && (data.tests ?? []).length > 0 && (
          <>
            <h4 style={{ margin: "8px 0" }}>Testler (rapor e-postası durumu ile)</h4>
            <TestsTable tests={data.tests} dateLocale={dateLocale} locale="tr" />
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
