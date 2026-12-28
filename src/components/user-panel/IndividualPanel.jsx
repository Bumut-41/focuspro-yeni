import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../auth/AuthContext.jsx";
import { useLocale } from "../../i18n/LocaleContext.jsx";
import { profileLabel } from "../../i18n/index.js";
import { scenarioDisplayName } from "../../profiles.js";
import { supabase } from "../../lib/supabase.js";
import { fetchMyTestSessions } from "../../services/myTests.js";
import { MyPurchasesPanel } from "../MyPurchasesPanel.jsx";
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Page, Stack } from "../ui.jsx";
import { buildProgramPlan, currentProgramWeek } from "./programPlan.js";

/**
 * Bireysel kullanıcı paneli (24.12.2026 canlı; program içeriği örnek).
 * viewAs verilirse (süper admin "kullanıcının gözünden gör"): o kullanıcının verisi, SALT OKUNUR
 * — işlem düğmeleri gizli, profil alanları kilitli, şifre bölümü yok.
 * Sekmeler: Özet · Programım · Testlerim · Profilim.
 * Sonuç görünürlüğü: şimdilik yalnızca tarih / katılımcı / tür (puan ve rapor yok) — karar bekliyor.
 * Metinler şimdilik yalnızca Türkçe (canlıya almadan önce EN / IT eklenecek).
 */

/** 12 haftalık program henüz başlamadı (24.12.2026) → sekme, "Bugün" kartı ve program kutusu gizli.
 *  Program açılınca true yapın (programPlan.js hazır). */
const PROGRAM_ENABLED = false;

const TABS = [
  { key: "ozet", label: "Özet" },
  ...(PROGRAM_ENABLED ? [{ key: "program", label: "Programım" }] : []),
  { key: "testler", label: "Testlerim" },
  { key: "profil", label: "Profilim" }
];

function fmtDate(d, dateLocale) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(dateLocale, { day: "2-digit", month: "long", year: "numeric" });
}

function Stat({ label, value, sub }) {
  return (
    <div className="fp-userpanel-stat">
      <span className="fp-userpanel-stat-label">{label}</span>
      <strong className="fp-userpanel-stat-value">{value}</strong>
      <span className="fp-userpanel-stat-sub">{sub}</span>
    </div>
  );
}

function TestBanner() {
  return (
    <Alert variant="info">
      <strong>Test sürümü.</strong> Bu panel geliştirme aşamasındadır; program içeriği örnektir.
    </Alert>
  );
}

export function IndividualPanel({ hasInviteTest = false, viewAs = null }) {
  const auth = useAuth();
  // viewAs prop (eski) ya da süper admin genel görüntüleme modu → salt okunur.
  const readOnly = !!viewAs || !!auth.isViewAs;
  const user = viewAs ? { id: viewAs.profile?.id, email: viewAs.profile?.email } : auth.user;
  const profile = viewAs ? viewAs.profile : auth.profile;
  const credits = viewAs ? viewAs.profile?.test_credits ?? 0 : auth.credits;
  const refreshProfile = auth.refreshProfile;
  const { locale, strings } = useLocale();
  const dateLocale = strings.meta?.dateLocale ?? "tr-TR";
  const [tab, setTab] = useState("ozet");
  const [tests, setTests] = useState([]);
  const [testsState, setTestsState] = useState({ loading: true, setupMissing: false, error: "" });

  useEffect(() => {
    if (viewAs) {
      setTests(viewAs.tests ?? []);
      setTestsState({ loading: false, setupMissing: false, error: "" });
      return undefined;
    }
    let alive = true;
    fetchMyTestSessions()
      .then(({ rows, setupMissing }) => {
        if (!alive) return;
        setTests(rows);
        setTestsState({ loading: false, setupMissing, error: "" });
      })
      .catch((e) => alive && setTestsState({ loading: false, setupMissing: false, error: e?.message || "Testler okunamadı" }));
    return () => {
      alive = false;
    };
  }, [viewAs]);

  const participants = useMemo(() => {
    const map = new Map();
    for (const t of tests) {
      const k = (t.participant_name || "—").trim();
      if (!map.has(k)) map.set(k, t);
    }
    return [...map.keys()];
  }, [tests]);

  const [programFor, setProgramFor] = useState("");
  useEffect(() => {
    if (!programFor && participants.length) setProgramFor(participants[0]);
  }, [participants, programFor]);

  const programTest = useMemo(
    () => tests.find((t) => (t.participant_name || "—").trim() === programFor) ?? null,
    [tests, programFor]
  );
  const plan = useMemo(() => buildProgramPlan(programTest), [programTest]);
  const week = currentProgramWeek(programTest?.created_at);

  return (
    <Page wide>
      <Card>
        <CardHeader
          title={`Hoş geldiniz, ${profile?.full_name ?? ""}`}
          description={PROGRAM_ENABLED ? "Programınızı, testlerinizi ve profil bilgilerinizi buradan takip edin." : "Testlerinizi ve profil bilgilerinizi buradan takip edin."}
          action={<Badge variant="primary">Bireysel</Badge>}
        />
        {!viewAs && PROGRAM_ENABLED && <TestBanner />}
        <div className="fp-userpanel-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={`fp-userpanel-tab${tab === t.key ? " is-active" : ""}`}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </Card>

      {tab === "ozet" && (
        <OverviewTab
          credits={credits}
          hasInviteTest={hasInviteTest}
          lastTest={tests[0]}
          week={week}
          plan={plan}
          dateLocale={dateLocale}
          onGo={setTab}
          readOnly={!!viewAs}
          purchases={viewAs ? viewAs.individual_purchases ?? [] : null}
        />
      )}
      {PROGRAM_ENABLED && tab === "program" && (
        <ProgramTab
          plan={plan}
          week={week}
          test={programTest}
          participants={participants}
          programFor={programFor}
          setProgramFor={setProgramFor}
          dateLocale={dateLocale}
        />
      )}
      {tab === "testler" && <TestsTab tests={tests} state={testsState} dateLocale={dateLocale} locale={locale} />}
      {tab === "profil" && <ProfileTab user={user} profile={profile} refreshProfile={refreshProfile} credits={credits} readOnly={readOnly} />}
    </Page>
  );
}

/* ── Özet ───────────────────────────────────────────────────────────────── */
function OverviewTab({ credits, hasInviteTest, lastTest, week, plan, dateLocale, onGo, readOnly = false, purchases = null }) {
  const today = plan?.weeks?.[Math.max(0, (week ?? 1) - 1)];
  return (
    <>
      <div className="fp-userpanel-stats">
        <Stat label="Test hakkınız" value={hasInviteTest ? "Davet" : credits} sub={hasInviteTest ? "Uzmanınızın daveti hazır" : "Her test 1 hak kullanır"} />
        <Stat label="Son test" value={lastTest ? fmtDate(lastTest.created_at, dateLocale) : "—"} sub={lastTest?.participant_name ?? "Henüz test yok"} />
        {PROGRAM_ENABLED && (
          <Stat label="Program" value={week ? `${week}. hafta` : "Başlamadı"} sub={week ? "12 haftalık gelişim programı" : "İlk testinizden sonra başlar"} />
        )}
      </div>

      {(PROGRAM_ENABLED || !readOnly) && (
        <Card>
          {PROGRAM_ENABLED ? (
            <CardHeader title="Bugün" description={today ? `${today.title} — ${today.focus}` : "Programınız ilk testinizden sonra oluşturulur."} />
          ) : (
            <CardHeader title="Test" description="Yeni bir test başlatabilir ya da test hakkı satın alabilirsiniz. Raporunuz test bitiminde e-posta adresinize gönderilir." />
          )}
          {PROGRAM_ENABLED && today ? (
            <ul className="fp-userpanel-tasks">
              {today.daily.map((d) => (
                <li key={d.title}>
                  <span className="fp-userpanel-task-kind">{d.kind}</span>
                  <strong>{d.title}</strong>
                  <span className="fp-userpanel-task-min">{d.minutes} dk</span>
                </li>
              ))}
            </ul>
          ) : null}
          <Stack gap={10} style={{ marginTop: 12 }} wrap>
            {readOnly ? null : hasInviteTest ? (
              <Button asLink to="/test" variant="primary">
                Davetli teste başla
              </Button>
            ) : credits < 1 ? (
              <Button asLink to="/test-satin-al" variant="primary">
                Test satın al
              </Button>
            ) : (
              <Button asLink to="/test" variant="primary">
                Yeni test başlat
              </Button>
            )}
            {PROGRAM_ENABLED && (
              <Button type="button" variant="secondary" onClick={() => onGo("program")}>
                Programı aç
              </Button>
            )}
          </Stack>
        </Card>
      )}

      {purchases ? <MyPurchasesPanel viewRole="individual" viewRows={purchases} /> : <MyPurchasesPanel />}
    </>
  );
}

/* ── Programım ──────────────────────────────────────────────────────────── */
function ProgramTab({ plan, week, test, participants, programFor, setProgramFor, dateLocale }) {
  if (!test) {
    return (
      <Card>
        <CardHeader title="12 Haftalık Gelişim Programı" />
        <EmptyState title="Programınız henüz başlamadı" description="İlk testinizi tamamladığınızda size özel 12 haftalık program burada oluşturulur." />
      </Card>
    );
  }
  return (
    <>
      <Card>
        <CardHeader
          title="12 Haftalık Gelişim Programı"
          description={`Başlangıç: ${fmtDate(test.created_at, dateLocale)} · Şu an ${week}. haftadasınız`}
          action={
            participants.length > 1 ? (
              <select className="fp-input fp-userpanel-select" value={programFor} onChange={(e) => setProgramFor(e.target.value)} aria-label="Katılımcı">
                {participants.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            ) : null
          }
        />
        <div className="fp-userpanel-progress" aria-label={`12 haftanın ${week}. haftası`}>
          {plan.weeks.map((w) => (
            <span
              key={w.n}
              className={`fp-userpanel-progress-step${w.n < week ? " is-done" : ""}${w.n === week ? " is-now" : ""}${w.retest ? " is-retest" : ""}`}
              title={`${w.n}. hafta — ${w.title}`}
            >
              {w.n}
            </span>
          ))}
        </div>
        <p className="fp-userpanel-note">
          İşaretli haftalar (6 ve 12) <strong>tekrar test</strong> haftalarıdır — gelişiminiz bu testlerle ölçülür.
        </p>
      </Card>

      {plan.weeks.map((w) => (
        <Card key={w.n} className={w.n === week ? "fp-userpanel-week is-now" : "fp-userpanel-week"}>
          <CardHeader
            title={`${w.n}. Hafta — ${w.title}`}
            description={w.focus}
            action={w.n === week ? <Badge variant="primary">Bu hafta</Badge> : w.retest ? <Badge>Tekrar test</Badge> : null}
          />
          <div className="fp-userpanel-week-grid">
            <div>
              <h4>Günlük</h4>
              <ul className="fp-userpanel-tasks">
                {w.daily.map((d) => (
                  <li key={d.title}>
                    <span className="fp-userpanel-task-kind">{d.kind}</span>
                    <strong>{d.title}</strong>
                    <span className="fp-userpanel-task-min">{d.minutes} dk</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4>Haftalık hedef</h4>
              <p>{w.goal}</p>
            </div>
          </div>
        </Card>
      ))}

      <Card>
        <CardHeader title="Gelişim grafikleri" description="Tekrar testleri yapıldıkça dikkat, zamanlama, dürtü kontrolü ve motor kontrol gelişiminiz burada grafikle gösterilecek." />
        <EmptyState title="Henüz yeterli veri yok" description="İlk tekrar testi 6. haftada." />
      </Card>
    </>
  );
}

/* ── Testlerim ──────────────────────────────────────────────────────────── */
function TestsTab({ tests, state, dateLocale, locale }) {
  return (
    <Card>
      <CardHeader
        title={`Testlerim (${tests.length})`}
        description="Tamamladığınız testler. Raporunuz test bitiminde e-posta adresinize gönderilir."
      />
      {state.setupMissing && (
        <Alert variant="warning">
          Test listesi için veritabanı kurulumu henüz yapılmadı (supabase/user-dashboard.sql).
        </Alert>
      )}
      {state.error && <Alert variant="error">{state.error}</Alert>}
      {state.loading ? (
        <p>Yükleniyor…</p>
      ) : !tests.length ? (
        <EmptyState title="Henüz test yok" description="İlk testinizi tamamladığınızda burada görünecek." />
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="fp-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th align="left">Tarih</th>
                <th align="left">Katılımcı</th>
                <th align="left">Yaş grubu</th>
                <th align="left">Test sürümü</th>
              </tr>
            </thead>
            <tbody>
              {tests.map((t) => (
                <tr key={t.id}>
                  <td>{fmtDate(t.created_at, dateLocale)}</td>
                  <td>
                    {t.participant_name}
                    {t.participant_age ? ` (${t.participant_age})` : ""}
                  </td>
                  <td>{profileLabel(t.profile_key, locale)}</td>
                  <td>{scenarioDisplayName(t.scenario_version)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/* ── Profilim ───────────────────────────────────────────────────────────── */
function ProfileTab({ user, profile, refreshProfile, credits, readOnly = false }) {
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [birth, setBirth] = useState(profile?.birth_date ?? "");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwMsg, setPwMsg] = useState(null);

  async function saveProfile(e) {
    e.preventDefault();
    setMsg(null);
    if (!fullName.trim()) return setMsg({ v: "error", t: "Ad soyad boş olamaz." });
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: fullName.trim(), birth_date: birth || null })
      .eq("id", user.id);
    setBusy(false);
    if (error) return setMsg({ v: "error", t: error.message });
    await refreshProfile();
    setMsg({ v: "success", t: "Profil bilgileriniz kaydedildi." });
  }

  async function changePassword(e) {
    e.preventDefault();
    setPwMsg(null);
    if (pw.length < 8) return setPwMsg({ v: "error", t: "Şifre en az 8 karakter olmalı." });
    if (pw !== pw2) return setPwMsg({ v: "error", t: "Şifreler aynı değil." });
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) return setPwMsg({ v: "error", t: error.message });
    setPw("");
    setPw2("");
    setPwMsg({ v: "success", t: "Şifreniz güncellendi." });
  }

  if (readOnly) {
    return (
      <Card>
        <CardHeader title="Profil bilgileri" />
        <div className="fp-userpanel-form">
          <Field label="Ad soyad">
            <Input value={profile?.full_name ?? ""} disabled />
          </Field>
          <Field label="Doğum tarihi">
            <Input type="date" value={profile?.birth_date ?? ""} disabled />
          </Field>
          <Field label="E-posta">
            <Input value={user?.email ?? ""} disabled />
          </Field>
          <Field label="Hesap türü / test hakkı">
            <Input value={`Bireysel · ${credits} test hakkı`} disabled />
          </Field>
        </div>
      </Card>
    );
  }

  return (
    <>
      <Card as="form" onSubmit={saveProfile}>
        <CardHeader title="Profil bilgileri" />
        <div className="fp-userpanel-form">
          <Field label="Ad soyad">
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </Field>
          <Field label="Doğum tarihi">
            <Input type="date" value={birth ?? ""} onChange={(e) => setBirth(e.target.value)} />
          </Field>
          <Field label="E-posta" hint="E-posta adresi değişikliği için bizimle iletişime geçin.">
            <Input value={user?.email ?? ""} disabled />
          </Field>
          <Field label="Hesap türü / test hakkı">
            <Input value={`Bireysel · ${credits} test hakkı`} disabled />
          </Field>
        </div>
        {msg && <Alert variant={msg.v}>{msg.t}</Alert>}
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Kaydediliyor…" : "Kaydet"}
        </Button>
      </Card>

      <Card as="form" onSubmit={changePassword}>
        <CardHeader title="Şifre değiştir" />
        <div className="fp-userpanel-form">
          <Field label="Yeni şifre">
            <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </Field>
          <Field label="Yeni şifre (tekrar)">
            <Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </Field>
        </div>
        {pwMsg && <Alert variant={pwMsg.v}>{pwMsg.t}</Alert>}
        <Button type="submit" variant="secondary">
          Şifreyi güncelle
        </Button>
      </Card>
    </>
  );
}
