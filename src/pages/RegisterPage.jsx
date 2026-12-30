import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { useLocale } from "../i18n/LocaleContext.jsx";
import { TurnstileBox, captchaReady } from "../components/TurnstileBox.jsx";
import { supabase } from "../lib/supabase.js";
import { ageFromBirthDate } from "../profiles.js";
import { getStoredInviteToken, setStoredInviteToken } from "../lib/inviteStorage.js";
import { acceptTestInvite, getInviteByToken } from "../services/invites.js";
import { authErrorMessage } from "../lib/authErrors.js";
import { BrandLogo } from "../components/BrandLogo.jsx";
import { OAuthButtons } from "../components/OAuthButtons.jsx";
import { Alert, Button, Card, Field, Input, Page, Select } from "../components/ui.jsx";

export default function RegisterPage() {
  const { user, isSupabaseReady, needsProfileCompletion } = useAuth();
  const { t } = useLocale();
  const [captchaToken, setCaptchaToken] = useState("");
  const captchaRef = useRef(null);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get("davet") || getStoredInviteToken();
  const isInviteRegister = Boolean(inviteToken);

  const [fullName, setFullName] = useState("");
  const [birth, setBirth] = useState("");
  const [role, setRole] = useState("individual");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (inviteToken) setStoredInviteToken(inviteToken);
  }, [inviteToken]);

  useEffect(() => {
    if (!inviteToken) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await getInviteByToken(inviteToken);
        if (!cancelled && data?.recipient_email) setEmail(data.recipient_email);
      } catch {
        /* ignore prefetch errors */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [inviteToken]);

  if (user) {
    const dest = needsProfileCompletion ? "/profil-tamamla" : isInviteRegister ? "/test" : "/panel";
    return <Navigate to={dest} replace />;
  }

  if (!isSupabaseReady) {
    return (
      <Page narrow>
        <Card>
          <div className="fp-auth-logo-wrap">
            <BrandLogo variant="auth" />
          </div>
          <h1 className="fp-auth-title">{t("auth.setupTitle")}</h1>
          <p className="fp-auth-sub">{t("auth.setupDescRegister")}</p>
        </Card>
      </Page>
    );
  }

  async function submit(e) {
    e.preventDefault();
    setMsg("");
    const age = ageFromBirthDate(birth);
    if (age === null || age < 18) {
      setMsg(t("auth.age18Required"));
      return;
    }
    if (password.length < 6) {
      setMsg(t("auth.passwordMin"));
      return;
    }
    if (!captchaReady(captchaToken)) {
      setMsg("Robot kontrolü tamamlanıyor, lütfen birkaç saniye sonra tekrar deneyin.");
      return;
    }
    setBusy(true);
    try {
      // Onay maili göndermeden kayıt (Supabase built-in SMTP saatlik limitine takılmaz).
      const { data, error: fnError } = await supabase.functions.invoke("register-account", {
        body: {
          email: email.trim().toLowerCase(),
          password,
          fullName: fullName.trim(),
          birthDate: birth,
          role: isInviteRegister ? "individual" : role,
          turnstileToken: captchaToken
        }
      });
      captchaRef.current?.reset();

      if (fnError) {
        setMsg(authErrorMessage(fnError, t));
        return;
      }
      if (data?.error) {
        setMsg(authErrorMessage(data, t));
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password
      });
      if (signInError) {
        setMsg(t("auth.registerSuccessLogin"));
        const loginPath = inviteToken ? `/giris?davet=${inviteToken}` : "/giris";
        setTimeout(() => navigate(loginPath), 2000);
        return;
      }

      if (inviteToken) {
        try {
          await acceptTestInvite(inviteToken);
        } catch {
          /* TestFlow / get_active_invite_for_user tekrar dener */
        }
      }
      navigate(inviteToken ? "/test" : "/panel", { replace: true });
    } catch (err) {
      setMsg(authErrorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  const msgVariant =
    msg === t("auth.registerSuccess") || msg === t("auth.registerSuccessLogin")
      ? "success"
      : msg
        ? "error"
        : null;

  return (
    <Page narrow>
      <Card as="form" onSubmit={submit} style={{ maxWidth: 520 }}>
        <div className="fp-auth-logo-wrap">
          <BrandLogo variant="auth" />
        </div>
        <h1 className="fp-auth-title">{isInviteRegister ? t("invite.registerTitle") : t("auth.registerTitle")}</h1>
        <p className="fp-auth-sub">{isInviteRegister ? t("invite.registerSub") : t("auth.registerSub")}</p>
        <OAuthButtons />
        <p className="fp-hint" style={{ textAlign: "center", margin: "8px 0 0" }}>
          {t("auth.registerEmailHint")}
        </p>
        <Field label={t("auth.fullName")}>
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required autoComplete="name" />
        </Field>
        <Field label={t("auth.birthDateMember")}>
          <Input type="date" value={birth} onChange={(e) => setBirth(e.target.value)} required />
        </Field>
        {!isInviteRegister && (
          <Field label={t("auth.accountType")}>
            <Select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="individual">{t("auth.roleIndividual")}</option>
              <option value="psychologist">{t("auth.rolePsychologist")}</option>
            </Select>
          </Field>
        )}
        <Field label={t("auth.email")}>
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            readOnly={isInviteRegister && Boolean(email)}
          />
        </Field>
        <Field label={t("auth.password")}>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="new-password" />
        </Field>
        {msgVariant && <Alert variant={msgVariant}>{msg}</Alert>}
        <TurnstileBox ref={captchaRef} onToken={setCaptchaToken} action="register" />
        <Button type="submit" variant="primary" className="fp-btn--block" disabled={busy} style={{ marginTop: 20 }}>
          {busy ? t("common.wait") : t("auth.registerBtn")}
        </Button>
        <p style={{ marginTop: 16, fontSize: "0.875rem" }}>
          <Link to={inviteToken ? `/giris?davet=${inviteToken}` : "/giris"}>{t("auth.hasAccount")}</Link>
        </p>
      </Card>
    </Page>
  );
}
