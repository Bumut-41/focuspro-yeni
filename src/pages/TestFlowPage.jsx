import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { useLocale } from "../i18n/LocaleContext.jsx";
import {
  ageFromBirthDate,
  getPracticeProfile,
  getProfile,
  profileKeyFromAge,
  DISTRACTOR_GIF_SECTIONS_QA
} from "../profiles.js";
import { computeReportMetrics } from "../reportHelpers.js";
import { ShapeView } from "../shapeUtils.jsx";
import { useAttentionTest } from "../useAttentionTest.js";
import { useTouchTest } from "../useTouchTest.js";
import { DistractorGif } from "../components/DistractorGif.jsx";
import { DecoyLayer } from "../components/DecoyLayer.jsx";
import { TestParticipantGuide } from "../components/TestParticipantGuide.jsx";
import { TargetExamplePair } from "../components/TargetExamplePair.jsx";
import { clearStoredInviteToken, getStoredInviteToken } from "../lib/inviteStorage.js";
import { acceptTestInvite, getActiveInviteForUser, parseRpcError } from "../services/invites.js";
import { fetchMyClients } from "../services/clients.js";
import { attachSessionPressTimeline, saveTestSession } from "../services/sessions.js";
import { deliverSessionReport } from "../services/emailReport.js";
import { Alert, Button, Card, Field, Input, Page, Select } from "../components/ui.jsx";
import { useTestChrome } from "../test/TestChromeContext.jsx";
import {
  AUDIO_CHECK_SOUND
} from "../copy/testInstructions.js";

// Dile göre zorunlu tanıtım videosu (yoksa eski 30 sn yönergesi gösterilir).
const INTRO_VIDEO_BY_LOCALE = {
  tr: "/video/focusprolab-tanitim.mp4",
  en: "/video/focusprolab-tanitim-en.mp4",
  it: "/video/focusprolab-tanitim-it.mp4"
};

export default function TestFlowPage() {
  const { refreshProfile, user, isPsychologist, credits, profile: account } = useAuth();
  const { t, strings, locale } = useLocale();
  const touchTest = useTouchTest();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const instr = touchTest
    ? { ...strings.test.instructions, ...strings.test.instructionsTouch }
    : strings.test.instructions;
  const [step, setStep] = useState("form");
  const [introVideoEnded, setIntroVideoEnded] = useState(false);
  /** Zorunlu tanıtım videosu: izlenen en ileri saniye (ileri sarmayı engellemek için). */
  const introWatchedRef = useRef(0);
  const [name, setName] = useState("");
  const [birth, setBirth] = useState("");
  const [gender, setGender] = useState("");
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState("");
  const [age, setAge] = useState("");
  const [pkey, setPkey] = useState("adult");
  const [logs, setLogs] = useState([]);
  const [pressTimeline, setPressTimeline] = useState([]);
  const [spaceVerified, setSpaceVerified] = useState(false);
  const [spaceCelebrating, setSpaceCelebrating] = useState(false);
  const [audioVerified, setAudioVerified] = useState(false);
  const [audioCelebrating, setAudioCelebrating] = useState(false);
  const [audioPlayError, setAudioPlayError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [reportDelivery, setReportDelivery] = useState(null);
  const [sessionId, setSessionId] = useState(null);
  const [pdfOwnerId, setPdfOwnerId] = useState(null);
  const [inviteId, setInviteId] = useState(null);
  const [inviteReady, setInviteReady] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [isInviteFlow, setIsInviteFlow] = useState(false);
  const [inviteUsed, setInviteUsed] = useState(false);
  const [clients, setClients] = useState([]);
  const [selectedClientId, setSelectedClientId] = useState("");
  const [clientSearch, setClientSearch] = useState("");
  const [practiceCompleted, setPracticeCompleted] = useState(false);
  const [countdown, setCountdown] = useState(null);
  const [activeTestProfile, setActiveTestProfile] = useState(() => getProfile("adult"));

  const spaceDoneLock = useRef(false);
  const spaceScreenRef = useRef(null);
  const completeSpaceCheckRef = useRef(() => {});
  const [spaceKeyLit, setSpaceKeyLit] = useState(false);
  const pendingPracticeStart = useRef(false);
  const pendingMainStart = useRef(false);
  const countdownKind = useRef("main");
  const audioDoneLock = useRef(false);
  const audioRef = useRef(null);
  const pdfSavedRef = useRef(false);
  const reportClientIdRef = useRef(null);
  const profile = getProfile(pkey, { age: Number(age) || null });
  const { setImmersive } = useTestChrome();

  useEffect(() => {
    if (["form", "prep", "spaceCheck", "audioCheck", "guide", "introVideo"].includes(step)) {
      setActiveTestProfile(getProfile(pkey, { age: Number(age) || null }));
    }
  }, [pkey, age, step]);

  const isImmersiveStep =
    step === "guide" ||
    step === "introVideo" ||
    step === "spaceCheck" ||
    step === "audioCheck" ||
    step === "brief" ||
    step === "countdown" ||
    step === "practiceRun" ||
    step === "run" ||
    step === "thanks";

  useEffect(() => {
    setImmersive(isImmersiveStep);
    return () => setImmersive(false);
  }, [isImmersiveStep, setImmersive]);

  useEffect(() => {
    const lock = touchTest && (step === "countdown" || step === "practiceRun" || step === "run");
    document.documentElement.classList.toggle("test-touch-lock", lock);
    return () => document.documentElement.classList.remove("test-touch-lock");
  }, [touchTest, step]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
        const tokenFromUrl = searchParams.get("invite") || searchParams.get("davet");
        const token = tokenFromUrl || getStoredInviteToken();
        try {
          let acceptedInviteId = null;
          if (token) {
            try {
              const accepted = await acceptTestInvite(token);
              acceptedInviteId = accepted?.invite_id || accepted?.id || null;
            } catch (acceptError) {
              const message = acceptError?.message || "";
              if (message.includes("invite_already_used") || message.includes("test_already_completed")) {
                clearStoredInviteToken();
                if (!cancelled) setInviteUsed(true);
              } else if (!cancelled) {
                // Token URL veya depodan gelsin — hatayı gizleme
                setInviteError(parseRpcError(acceptError, t));
              }
            }
          }
          // Token olmasa bile e-postadaki bekleyen daveti bağlar (SQL fix-invite-claim-by-email)
          const active = await getActiveInviteForUser().catch(() => null);
          if (cancelled) return;
          // Uzman hesabı: davet testi YALNIZCA davet bağlantısıyla (token) başlar. Bağlantısız açılan /test,
          // uzmanın kendi danışan testidir — kabul edilmiş ama bitmemiş bir davet ona karışmasın.
          const activeOk = active?.id && !active.completed && (!isPsychologist || Boolean(token));
          const resolvedId = acceptedInviteId || (activeOk ? active.id : null);
          if (resolvedId) {
            setInviteId(resolvedId);
            setIsInviteFlow(true);
            setInviteUsed(false);
            setInviteError("");
          }
          setInviteReady(true);
      } catch (e) {
        if (!cancelled) {
          setInviteError(parseRpcError(e, t));
          setInviteReady(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams, t, isPsychologist]);

  useEffect(() => {
    if (!isPsychologist) return;
    let cancelled = false;
    fetchMyClients()
      .then((rows) => {
        if (!cancelled) setClients(rows);
      })
      .catch(() => {
        if (!cancelled) setClients([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isPsychologist]);

  const onDone = useCallback(
    async (snapshot, targetSnap, timeline) => {
      setLogs(snapshot);
      setPressTimeline(timeline ?? []);
      setSaveError("");
      setReportDelivery({ status: "working" });
      setStep("thanks");
      const withTimeout = (promise, ms, code = "timeout") =>
        Promise.race([
          promise,
          new Promise((_, reject) => {
            window.setTimeout(() => reject(Object.assign(new Error(code), { code })), ms);
          })
        ]);
      try {
        const metrics = {
          ...computeReportMetrics(
            snapshot,
            profile.lateResponseMs,
            {
              pressTimeline: timeline ?? [],
              age: Number(age) || null,
              locale
            },
            Number(age) || null,
            profile
          ),
          lateResponseMs: profile.lateResponseMs,
          // Hangi tempo senaryosu ile alındı (rapor yeniden hesaplama / V6 puanlama bunu okur)
          scenarioVersion: profile.scenarioVersion ?? "v6.2",
          profileVariant: profile.variantKey ?? pkey
        };
        const participantSnap = { name, age, birthDate: birth, gender };
        const pressSnap = timeline ?? [];
        // İlk RPC’yi küçült: basış çizelgesi ayrı gider (teşekkür ekranı daha çabuk açılır)
        const { sessionId: id, ownerId } = await saveTestSession({
          participant: participantSnap,
          profileKey: pkey,
          logs: snapshot,
          metrics,
          target: targetSnap,
          pressTimeline: [],
          inviteId: inviteId || null
        });
        setSessionId(id);
        const ownerForPdf = ownerId || user?.id || null;
        setPdfOwnerId(ownerForPdf);
        if (inviteId) clearStoredInviteToken();

        // Cevaplar DB'de → hemen “kapatabilirsiniz”; profil / timeline / PDF arka planda
        const clientId = reportClientIdRef.current;
        const shouldAutoEmail = !isPsychologist && !isInviteFlow;
        const expectedEmail = (() => {
          if (clientId) {
            const client = clients.find((row) => row.id === clientId);
            if (client?.email) return client.email;
          }
          return user?.email || null;
        })();

        if (isPsychologist || isInviteFlow) {
          setReportDelivery({
            status: "pdf_saved",
            sessionSaved: true,
            pdfSaved: false,
            emailSkipped: true
          });
        } else {
          setReportDelivery({
            status: "done",
            sessionSaved: true,
            pdfSaved: false
          });
        }

        void refreshProfile().catch(() => {});

        if (!ownerForPdf || !id) {
          return;
        }

        pdfSavedRef.current = true;
        void attachSessionPressTimeline(id, pressSnap).catch((e) => {
          console.warn("press_timeline_attach_failed", e?.message || e);
        });

        // PDF/mail UI’yi bloklamasın (tablet takılması / “kapatmayın”da kalma)
        void withTimeout(
          deliverSessionReport({
            userId: ownerForPdf,
            sessionId: id,
            participant: participantSnap,
            profile,
            logs: snapshot,
            target: targetSnap,
            pressTimeline: pressSnap,
            locale,
            clientId,
            sendEmail: shouldAutoEmail,
            saveAdminPdf: false
          }),
          75_000,
          "pdf_timeout"
        )
          .then((delivery) => {
            if (delivery.ok && delivery.emailSkipped) {
              setReportDelivery({
                status: "pdf_saved",
                sessionSaved: true,
                pdfSaved: true,
                emailSkipped: true
              });
            } else if (delivery.ok) {
              setReportDelivery({
                status: "ok",
                sessionSaved: true,
                pdfSaved: true,
                email: delivery.email || expectedEmail
              });
            } else if (delivery.pdfSaved) {
              console.warn("report_email_failed", delivery.code, delivery.detail);
              setReportDelivery({
                status: "pdf_ok_mail_failed",
                sessionSaved: true,
                pdfSaved: true,
                code: delivery.code || "send_failed",
                detail: delivery.detail || null,
                email: expectedEmail
              });
            } else {
              console.warn("report_delivery_failed", delivery.code, delivery.detail);
              setReportDelivery((prev) => ({
                ...(prev || {}),
                status: prev?.status === "ok" ? "ok" : "done",
                sessionSaved: true,
                pdfSaved: false,
                code: delivery.code || "unexpected"
              }));
            }
          })
          .catch((pdfErr) => {
            console.warn("report_delivery_timeout_or_error", pdfErr?.code || pdfErr?.message);
          });
      } catch (e) {
        const m = e?.message || "";
        if (m.includes("no_credits")) setSaveError(t("test.noCredits"));
        else if (m.includes("invite_")) setSaveError(parseRpcError(e, t));
        else setSaveError(t("test.saveError", { msg: m }));
        setReportDelivery({ status: "failed", sessionSaved: false });
        pdfSavedRef.current = false;
      }
    },
    [
      profile,
      name,
      age,
      birth,
      gender,
      pkey,
      refreshProfile,
      t,
      locale,
      inviteId,
      user?.id,
      user?.email,
      clients,
      isPsychologist,
      isInviteFlow
    ]
  );

  const handleTestFinished = useCallback(
    (snapshot, targetSnap, timeline) => {
      if (activeTestProfile.isPractice) {
        setPracticeCompleted(true);
        setActiveTestProfile(getProfile(pkey, { age: Number(age) || null }));
        setStep("brief");
        return;
      }
      onDone(snapshot, targetSnap, timeline);
    },
    [activeTestProfile.isPractice, pkey, onDone]
  );

  const { target, scene, gifs, decoys, running, start, register } = useAttentionTest(activeTestProfile, {
      onFinished: handleTestFinished
    });

  const handleStagePointerDown = useCallback(
    (event) => {
      if (typeof event.button === "number" && event.button > 0) return;
      if (event.cancelable) event.preventDefault();
      register();
    },
    [register]
  );

  const participant = { name, age, birthDate: birth, gender };

  const playAudioSample = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio(AUDIO_CHECK_SOUND);
      audioRef.current.volume = 0.65;
    }
    audioRef.current.currentTime = 0;
    return audioRef.current.play().catch(() => {
      setAudioPlayError(t("test.audioPlayError"));
      return Promise.reject();
    });
  }, []);

  const completeSpaceCheck = useCallback(() => {
    if (spaceCelebrating || spaceDoneLock.current) return;
    spaceDoneLock.current = true;
    setSpaceKeyLit(true);
    setAudioPlayError("");
    playAudioSample().catch(() => {});
    setSpaceCelebrating(true);
    window.setTimeout(() => {
      setSpaceVerified(true);
      setStep("audioCheck");
      setSpaceCelebrating(false);
      setSpaceKeyLit(false);
      spaceDoneLock.current = false;
    }, 950);
  }, [spaceCelebrating, playAudioSample]);

  completeSpaceCheckRef.current = completeSpaceCheck;

  const handleSpaceProbeKey = useCallback((e) => {
    const isSpace = e.code === "Space" || e.key === " " || e.key === "Spacebar";
    if (!isSpace || e.repeat) return;
    const el = document.activeElement;
    const typing =
      el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
    if (typing) return;
    e.preventDefault();
    e.stopPropagation();
    completeSpaceCheckRef.current();
  }, []);

  const handleAudioNotHeard = useCallback(() => {
    setAudioPlayError(t("test.audioRetry"));
    playAudioSample().then(() => setAudioPlayError(""));
  }, [playAudioSample, t]);

  const completeAudioCheck = useCallback(() => {
    if (audioCelebrating || audioDoneLock.current) return;
    audioDoneLock.current = true;
    setAudioCelebrating(true);
    if (audioRef.current) {
      audioRef.current.pause();
    }
    window.setTimeout(() => {
      setAudioVerified(true);
      // 30.12.2026: TR/EN/IT'de "30 saniyelik deneme yönergesi" yerine ZORUNLU tanıtım videosu; video bitince alıştırma başlar.
      introWatchedRef.current = 0;
      setIntroVideoEnded(false);
      setStep(INTRO_VIDEO_BY_LOCALE[locale] ? "introVideo" : "guide");
      setAudioCelebrating(false);
      audioDoneLock.current = false;
    }, 950);
  }, [audioCelebrating, locale]);

  function beginWithParticipant(nextName, nextBirth, nextGender, nextConsent) {
    const a = ageFromBirthDate(nextBirth);
    if (a === null || a < 6 || a > 99) {
      setErr(t("test.errBirth"));
      return;
    }
    const k = profileKeyFromAge(a);
    if ((k === "child" || k === "teen") && !nextConsent) {
      setErr(t("test.errConsent"));
      return;
    }
    setName(nextName);
    setBirth(nextBirth);
    setGender(nextGender);
    setConsent(nextConsent);
    setAge(String(a));
    setPkey(k);
    setSpaceVerified(false);
    setAudioVerified(false);
    setPracticeCompleted(false);
    spaceDoneLock.current = false;
    audioDoneLock.current = false;
    setSpaceCelebrating(false);
    setSpaceKeyLit(false);
    setAudioCelebrating(false);
    setAudioPlayError("");
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    // 30.12.2026: Yönergelerden önce tanıtım videosu (yalnızca Türkçe arayüzde; video Türkçe).
    setStep("prep");
  }

  function submitForm(e) {
    e.preventDefault();
    setErr("");
    if (isPsychologist && !isInviteFlow) {
      const client = clients.find((row) => row.id === selectedClientId);
      if (!client) {
        setErr(t("clients.errPick"));
        return;
      }
      const clientAge = ageFromBirthDate(client.birth_date);
      const clientKey = profileKeyFromAge(clientAge);
      const consented = client.guardian_consent || (clientKey !== "child" && clientKey !== "teen");
      reportClientIdRef.current = client.id;
      beginWithParticipant(client.full_name, client.birth_date, client.gender, consented);
      return;
    }
    reportClientIdRef.current = null;
    if (!name.trim()) {
      setErr(t("test.errName"));
      return;
    }
    if (!gender) {
      setErr(t("test.errGender"));
      return;
    }
    beginWithParticipant(name.trim(), birth, gender, consent);
  }

  function beginCountdown(kind) {
    countdownKind.current = kind;
    setCountdown(3);
    setStep("countdown");
  }

  function startPractice() {
    if (!spaceVerified || !audioVerified) return;
    setActiveTestProfile(getPracticeProfile(getProfile(pkey, { age: Number(age) || null })));
    beginCountdown("practice");
  }

  function beginTest() {
    if (!spaceVerified || !audioVerified || !practiceCompleted) return;
    setLogs([]);
    setSessionId(null);
    pdfSavedRef.current = false;
    setActiveTestProfile(getProfile(pkey, { age: Number(age) || null }));
    beginCountdown("main");
  }

  useEffect(() => {
    if (step !== "countdown" || countdown == null) return undefined;
    const timer = window.setTimeout(() => {
      if (countdown === "go") {
        setCountdown(null);
        if (countdownKind.current === "practice") {
          pendingPracticeStart.current = true;
          setStep("practiceRun");
        } else {
          pendingMainStart.current = true;
          setStep("run");
        }
        return;
      }
      setCountdown((n) => (n <= 1 ? "go" : n - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [step, countdown]);

  useEffect(() => {
    if (step === "practiceRun" && pendingPracticeStart.current) {
      pendingPracticeStart.current = false;
      start();
    }
  }, [step, start, activeTestProfile]);

  useEffect(() => {
    if (step === "run" && pendingMainStart.current && !activeTestProfile.isPractice) {
      pendingMainStart.current = false;
      start();
    }
  }, [step, start, activeTestProfile]);

  // Yalnızca oturum RPC bitene kadar sekme kapatmayı engelle (PDF uzun sürebilir).
  useEffect(() => {
    if (reportDelivery?.status !== "working") return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [reportDelivery?.status]);

  // Teşekkür: cevaplar kaydolunca ana sayfaya yönlendir.
  useEffect(() => {
    if (step !== "thanks") return undefined;
    const st = reportDelivery?.status;
    if (!st || st === "working") return undefined;
    const id = window.setTimeout(() => navigate("/", { replace: true }), 5_000);
    return () => window.clearTimeout(id);
  }, [step, navigate, reportDelivery?.status]);

  useEffect(() => {
    if (step !== "spaceCheck" || spaceCelebrating) return undefined;
    document.addEventListener("keydown", handleSpaceProbeKey, true);
    return () => document.removeEventListener("keydown", handleSpaceProbeKey, true);
  }, [step, spaceCelebrating, handleSpaceProbeKey]);

  useEffect(() => {
    if (step === "spaceCheck") {
      spaceDoneLock.current = false;
      setSpaceCelebrating(false);
      setSpaceKeyLit(false);
      const focusTimer = window.setTimeout(() => {
        spaceScreenRef.current?.focus({ preventScroll: true });
      }, 0);
      return () => window.clearTimeout(focusTimer);
    }
    if (step === "audioCheck") {
      audioDoneLock.current = false;
      setAudioCelebrating(false);
      setAudioPlayError("");
      const t = window.setTimeout(() => {
        playAudioSample().catch(() => {});
      }, 350);
      return () => window.clearTimeout(t);
    }
    if (step !== "audioCheck" && audioRef.current) {
      audioRef.current.pause();
    }
    return undefined;
  }, [step, playAudioSample]);

  if (!user) return <Navigate to="/giris" replace />;

  if (!inviteReady) {
    return (
      <Page narrow>
        <p className="fp-loading">{t("common.loading")}</p>
      </Page>
    );
  }

  if (inviteUsed && !isInviteFlow) {
    return (
      <Page narrow>
        <Card>
          <h2 className="fp-card-title">{t("invite.usedTitle")}</h2>
          <p className="fp-card-desc">{t("invite.usedBody")}</p>
          <Button asLink to="/panel" variant="secondary" style={{ marginTop: 16 }}>
            {t("common.backToPanel")}
          </Button>
        </Card>
      </Page>
    );
  }

  // Davet hatasını "kredi yok" ekranının önüne koy
  if (inviteError && !inviteId) {
    return (
      <Page narrow>
        <Card>
          <Alert variant="error">{inviteError}</Alert>
          <Button asLink to="/panel" variant="secondary" style={{ marginTop: 16 }}>
            {t("common.backToPanel")}
          </Button>
        </Card>
      </Page>
    );
  }

  const needsPurchase =
    !isInviteFlow && credits < 1 && (account?.role === "individual" || account?.role === "psychologist");
  if (needsPurchase) {
    return (
      <Page narrow>
        <Card>
          <h2 className="fp-card-title">{t("dashboard.noTestCreditsTitle")}</h2>
          <p className="fp-card-desc">{t("dashboard.noTestCredits")}</p>
          <Button
            asLink
            to={account?.role === "psychologist" ? "/uzman-test-satin-al" : "/test-satin-al"}
            variant="primary"
            style={{ marginTop: 16 }}
          >
            {t("nav.buyTest")}
          </Button>
        </Card>
      </Page>
    );
  }

  return (
    <div
      className={
        isImmersiveStep
          ? `test-flow test-flow--immersive${step === "guide" || step === "introVideo" ? " test-flow--page" : ""}`
          : "test-flow"
      }
      style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center" }}
    >
      {!isImmersiveStep && (
        <Page narrow>
          <Link to="/panel" className="fp-back-link">
            {t("common.backToPanel")}
          </Link>
        </Page>
      )}

      {step === "form" && (
        <Page narrow>
          <Card as="form" onSubmit={submitForm}>
            <h2 className="fp-card-title">
              {isPsychologist && !isInviteFlow ? t("clients.pickTitle") : t("test.participantTitle")}
            </h2>
            <p className="fp-card-desc">
              {isPsychologist && !isInviteFlow
                ? t("clients.pickDesc")
                : isInviteFlow
                  ? t("test.participantDescInvite")
                  : t("test.participantDesc")}
            </p>
            {isPsychologist && !isInviteFlow ? (
              clients.length ? (
                <div className="fp-client-pick">
                  <Field label={t("clients.search")}>
                    <Input
                      value={clientSearch}
                      onChange={(e) => {
                        setClientSearch(e.target.value);
                        setSelectedClientId("");
                      }}
                      placeholder={t("clients.searchPlaceholder")}
                      autoComplete="off"
                      autoFocus
                    />
                  </Field>
                  {(() => {
                    const q = clientSearch.trim().toLocaleLowerCase("tr");
                    if (q.length < 1) {
                      return <p className="fp-hint">{t("clients.searchHint")}</p>;
                    }
                    const matches = clients
                      .filter((c) => {
                        const hay = [c.full_name, c.email, c.phone]
                          .filter(Boolean)
                          .join(" ")
                          .toLocaleLowerCase("tr");
                        return hay.includes(q);
                      })
                      .slice(0, 12);
                    if (!matches.length) {
                      return <Alert variant="info">{t("clients.searchNoMatch")}</Alert>;
                    }
                    return matches.map((client) => (
                      <label
                        key={client.id}
                        className={`fp-client-pick-row${selectedClientId === client.id ? " fp-client-pick-row--selected" : ""}`}
                      >
                        <input
                          type="radio"
                          name="client-pick"
                          checked={selectedClientId === client.id}
                          onChange={() => setSelectedClientId(client.id)}
                        />
                        <span>
                          <strong>{client.full_name}</strong>
                          {client.email ? <small>{client.email}</small> : null}
                          {client.phone ? <small>{client.phone}</small> : null}
                        </span>
                      </label>
                    ));
                  })()}
                </div>
              ) : (
                <Alert variant="info">{t("clients.pickEmpty")}</Alert>
              )
            ) : (
            <>
            <Field label={t("auth.fullName")}>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </Field>
            <Field label={t("auth.birthDate")}>
              <Input
                type="date"
                value={birth}
                onChange={(e) => {
                  setBirth(e.target.value);
                  const a = ageFromBirthDate(e.target.value);
                  setPkey(a == null ? "adult" : profileKeyFromAge(a));
                  if (profileKeyFromAge(a) === "adult") setConsent(false);
                }}
                required
              />
            </Field>
            <Field label={t("test.gender")}>
              <Select value={gender} onChange={(e) => setGender(e.target.value)}>
                <option value="">{t("common.select")}</option>
                <option value="Kadın">{t("test.genderFemale")}</option>
                <option value="Erkek">{t("test.genderMale")}</option>
              </Select>
            </Field>
            {(pkey === "child" || pkey === "teen") && (
              <label className="fp-checkbox-row">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>{t("test.consent")}</span>
              </label>
            )}
            </>
            )}
            {err && <Alert variant="error">{err}</Alert>}
            <Button type="submit" variant="primary" className="fp-btn--block" style={{ marginTop: 20 }}>
              {isPsychologist && !isInviteFlow ? t("clients.startTest") : t("common.continue")}
            </Button>
          </Card>
        </Page>
      )}

      {step === "introVideo" && (
        <div className="test-brief-card test-intro-video-card">
          <h2 className="test-intro-video-title">{t("test.introVideo.title")}</h2>
          <video
            className="test-intro-video"
            src={INTRO_VIDEO_BY_LOCALE[locale]}
            key={locale}
            controls
            controlsList="nodownload noplaybackrate"
            disablePictureInPicture
            autoPlay
            playsInline
            preload="auto"
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (!v.seeking && v.currentTime > introWatchedRef.current) introWatchedRef.current = v.currentTime;
            }}
            onSeeking={(e) => {
              // Zorunlu izleme: henüz izlenmemiş kısma ileri sarılamaz (geri sarmak serbest).
              const v = e.currentTarget;
              if (v.currentTime > introWatchedRef.current + 0.75) v.currentTime = introWatchedRef.current;
            }}
            onRateChange={(e) => {
              if (e.currentTarget.playbackRate !== 1) e.currentTarget.playbackRate = 1;
            }}
            onEnded={(e) => {
              if (introWatchedRef.current >= (e.currentTarget.duration || 0) - 1.5) setIntroVideoEnded(true);
            }}
          />
          <div className="test-intro-video-actions">
            <button type="button" className="test-brief-start" disabled={!introVideoEnded} onClick={startPractice}>
              {introVideoEnded ? t("test.introVideo.continue") : t("test.introVideo.waiting")}
            </button>
          </div>
        </div>
      )}

      {step === "prep" && (
        <div className="test-brief-card test-brief-card--instructions test-prep-card">
          <div className="test-brief-instructions">
            {strings.test.prep.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
          <button type="button" className="test-brief-start" onClick={() => setStep("spaceCheck")}>
            {t("test.prep.continue")}
          </button>
        </div>
      )}

      {step === "guide" && (
        <TestParticipantGuide onStartPractice={startPractice} touchTest={touchTest} />
      )}

      {step === "spaceCheck" && (
        <div
          className={touchTest ? "space-screen space-screen--touch" : "space-screen"}
          ref={spaceScreenRef}
          tabIndex={-1}
          onKeyDown={handleSpaceProbeKey}
          onPointerDown={
            touchTest
              ? (event) => {
                  if (typeof event.button === "number" && event.button > 0) return;
                  completeSpaceCheck();
                }
              : undefined
          }
          aria-label={t(touchTest ? "test.spaceTitleTouch" : "test.spaceTitle")}
        >
          <div className="space-screen-bg" aria-hidden />
          <div className="space-screen-bg space-screen-bg--2" aria-hidden />
          <div className="space-screen-inner">
            <p className="space-screen-kicker">{t(touchTest ? "test.stepSpaceTouch" : "test.stepSpace")}</p>
            {!spaceCelebrating ? (
              touchTest ? (
                <>
                  <h2 className="space-screen-head">{t("test.spaceTitleTouch")}</h2>
                  <p className="space-screen-sub">{t("test.spaceSubTouch")}</p>
                  <div className="space-screen-visual" aria-hidden>
                    <div className="space-screen-ring space-screen-ring--r1" />
                    <div className="space-screen-ring space-screen-ring--r2" />
                    <div className="space-screen-ring space-screen-ring--r3" />
                    <div className={`space-screen-tap${spaceKeyLit ? " is-pressed" : ""}`}>
                      <span>{t("test.spaceNudgeTouch")}</span>
                    </div>
                  </div>
                  <p className="space-screen-keyhint">{t("test.spaceKeyboardHint")}</p>
                </>
              ) : (
                <>
                  <h2 className="space-screen-head">{t("test.spaceTitle")}</h2>
                  <p className="space-screen-sub">{t("test.spaceSub")}</p>
                  <div className="space-screen-visual" aria-hidden>
                    <div className="space-screen-ring space-screen-ring--r1" />
                    <div className="space-screen-ring space-screen-ring--r2" />
                    <div className="space-screen-ring space-screen-ring--r3" />
                    <div className="space-screen-key-wrap">
                      <div className={`space-screen-key${spaceKeyLit ? " is-pressed" : " space-screen-key--pulse"}`}>
                        <span className="space-screen-key-label">SPACE</span>
                      </div>
                      <p className="space-screen-nudge">{t("test.spaceNudge")}</p>
                    </div>
                  </div>
                </>
              )
            ) : (
              <div className="space-screen-win">
                <span className="space-screen-win-burst" aria-hidden />
                <span className="space-screen-win-check">✓</span>
                <p className="space-screen-win-title">{t(touchTest ? "test.spaceOkTouch" : "test.spaceOk")}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {step === "audioCheck" && (
        <div className="space-screen">
          <div className="space-screen-bg" aria-hidden />
          <div className="space-screen-bg space-screen-bg--2" aria-hidden />
          <div className="space-screen-inner">
            <p className="space-screen-kicker">{t("test.stepAudio")}</p>
            {!audioCelebrating ? (
              <>
                <h2 className="space-screen-head">{t("test.audioTitle")}</h2>
                <p className="space-screen-sub">{t("test.audioSub")}</p>
                <div className="space-screen-actions">
                  <button type="button" className="space-screen-confirm" onClick={() => completeAudioCheck()}>
                    {t("test.audioHeard")}
                  </button>
                  <button type="button" className="space-screen-deny" onClick={handleAudioNotHeard}>
                    {t("test.audioNotHeard")}
                  </button>
                </div>
                {audioPlayError && (
                  <p className="space-screen-error" role="alert">
                    {audioPlayError}
                  </p>
                )}
              </>
            ) : (
              <div className="space-screen-win">
                <span className="space-screen-win-check">✓</span>
                <p className="space-screen-win-title">{t("common.ok")}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {step === "practiceRun" && running && (
        <div
          className={touchTest ? "test-run-stage test-run-stage--fill" : "test-run-stage"}
          role="presentation"
          onPointerDown={handleStagePointerDown}
        >
          <DecoyLayer decoys={decoys} />
          {gifs.map((g) => (
            <DistractorGif
              key={g.id}
              item={g}
              onError={(e) => {
                e.target.style.display = "none";
              }}
            />
          ))}
          {scene && (
            <span className="test-run-target">
              <ShapeView shape={scene.shape} color={scene.color} size={140} />
            </span>
          )}
          <p className="test-practice-banner">{t("test.practiceBanner")}</p>
        </div>
      )}

      {step === "brief" && target && practiceCompleted && (
        <div className="test-brief-card test-brief-card--instructions">
          <p className="test-brief-kicker">{t("test.stepMain")}</p>
          <h2 className="test-brief-title">{instr.title}</h2>
          <div className="test-brief-instructions">
            {instr.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
            <TargetExamplePair
              title={instr.exampleTitle}
              pressLabel={instr.examplePress}
              dontPressLabel={instr.exampleDontPress}
              pressCaption={instr.examplePressCaption}
              dontCaption={instr.exampleDontCaption}
            />
            <p>{instr.briefExtra}</p>
            {DISTRACTOR_GIF_SECTIONS_QA && (
              <p className="test-brief-qa-hint" role="status">
                {t("test.qaHint")}
              </p>
            )}
            <p className="test-brief-instructions-emphasis">{instr.briefEmphasis}</p>
          </div>
          <button type="button" onClick={beginTest} className="test-brief-start">
            {t("test.startTest")}
          </button>
        </div>
      )}

      {step === "countdown" && countdown != null && (
        <div className="test-countdown" role="status" aria-live="assertive" aria-atomic="true">
          <span
            key={countdown}
            className={countdown === "go" ? "test-countdown-num test-countdown-num--word" : "test-countdown-num"}
          >
            {countdown === "go" ? t("test.countdownGo") : countdown}
          </span>
        </div>
      )}

      {step === "run" && running && (
        <div
          className={touchTest ? "test-run-stage test-run-stage--fill" : "test-run-stage"}
          role="presentation"
          onPointerDown={handleStagePointerDown}
        >
          <DecoyLayer decoys={decoys} />
          {gifs.map((g) => (
            <DistractorGif
              key={g.id}
              item={g}
              onError={(e) => {
                e.target.style.display = "none";
              }}
            />
          ))}
          {scene && (
            <span className="test-run-target">
              <ShapeView shape={scene.shape} color={scene.color} size={140} />
            </span>
          )}
        </div>
      )}

      {step === "thanks" && (
        <div className="space-screen">
          <div className="space-screen-bg" aria-hidden />
          <div className="space-screen-bg space-screen-bg--2" aria-hidden />
          <div className="space-screen-inner">
            <div className="space-screen-win">
              <span className="space-screen-win-check">✓</span>
              <h2 className="space-screen-win-title">{t("test.thankYouTitle")}</h2>
              <p className="space-screen-win-sub">
                {isInviteFlow || isPsychologist ? t("test.thankYouBodySpecialist") : t("test.thankYouBody")}
              </p>
              {reportDelivery?.status === "working" && (
                <p className="space-screen-win-sub" role="status" aria-live="polite">
                  {t("test.reportWorkingPdfOnly")}
                </p>
              )}
              {reportDelivery?.status === "pdf_saved" && (
                <p className="space-screen-win-sub" role="status" aria-live="polite">
                  {isPsychologist && !isInviteFlow
                    ? t("test.reportPdfSavedManual")
                    : t("test.reportPdfSavedInvite")}
                </p>
              )}
              {reportDelivery?.status === "ok" && !(isPsychologist || isInviteFlow) && (
                <p className="space-screen-win-sub" role="status" aria-live="polite">
                  {reportDelivery.email
                    ? t("test.reportOk", { email: reportDelivery.email })
                    : t("test.reportOkNoEmail")}
                </p>
              )}
              {reportDelivery && reportDelivery.status !== "working" && (
                <>
                  <p
                    className="space-screen-win-sub"
                    role="status"
                    aria-live="polite"
                    style={{ fontWeight: 700, marginTop: 12 }}
                  >
                    {t("test.reportDoneCloseOk")}
                  </p>
                  <p className="space-screen-win-sub" style={{ opacity: 0.9 }}>
                    {t("test.thanksRedirectHint")}
                  </p>
                  <button
                    type="button"
                    className="test-brief-start"
                    style={{ marginTop: 18 }}
                    onClick={() => navigate("/", { replace: true })}
                  >
                    {t("test.thanksGoHome")}
                  </button>
                </>
              )}
              {/* PDF/mail teknik hataları ve skorlar katılımcıya gösterilmez; uzman panelinden. */}
              {saveError && (
                <p className="space-screen-error" role="alert">
                  {saveError}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
