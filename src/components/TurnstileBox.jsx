import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { useLocale } from "../i18n/LocaleContext.jsx";

/**
 * Cloudflare Turnstile — görünmez robot kontrolü (30.12.2026).
 * Site anahtarı herkese açıktır (VITE_TURNSTILE_SITE_KEY). Anahtar yoksa hiçbir şey göstermez ve jeton boş kalır;
 * sunucuda TURNSTILE_SECRET_KEY de yoksa doğrulama atlanır (kurulum geçişi).
 * Normal kullanıcı çoğu zaman hiçbir şey görmez; şüpheli durumda küçük bir kutu çıkar.
 */
// Site anahtarı herkese açıktır (gizli değildir). Gizli anahtar yalnızca Supabase secret TURNSTILE_SECRET_KEY.
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || "0x4AAAAAAHJVIqPm_e-Ga_BG";
const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let scriptPromise = null;
function loadScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = SCRIPT_SRC;
      s.async = true;
      s.defer = true;
      s.onload = () => resolve(window.turnstile);
      s.onerror = () => {
        scriptPromise = null;
        reject(new Error("turnstile_load_failed"));
      };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

export const TurnstileBox = forwardRef(function TurnstileBox({ onToken, action = "form" }, ref) {
  const { locale } = useLocale();
  const holder = useRef(null);
  const widgetId = useRef(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useImperativeHandle(ref, () => ({
    reset() {
      onTokenRef.current?.("");
      if (window.turnstile && widgetId.current != null) window.turnstile.reset(widgetId.current);
    }
  }));

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return undefined;
    let cancelled = false;
    loadScript()
      .then((ts) => {
        if (cancelled || !holder.current || widgetId.current != null) return;
        widgetId.current = ts.render(holder.current, {
          sitekey: TURNSTILE_SITE_KEY,
          action,
          appearance: "interaction-only",
          language: locale === "it" ? "it" : locale === "en" ? "en" : "tr",
          callback: (token) => onTokenRef.current?.(token),
          "expired-callback": () => onTokenRef.current?.(""),
          "error-callback": () => onTokenRef.current?.("")
        });
      })
      .catch(() => onTokenRef.current?.(""));
    return () => {
      cancelled = true;
      if (window.turnstile && widgetId.current != null) {
        try {
          window.turnstile.remove(widgetId.current);
        } catch {
          /* yok say */
        }
      }
      widgetId.current = null;
    };
  }, [action, locale]);

  if (!TURNSTILE_SITE_KEY) return null;
  return <div ref={holder} className="fp-turnstile" />;
});

/** Form gönderilebilir mi? (anahtar yoksa her zaman evet) */
export function captchaReady(token) {
  return !TURNSTILE_SITE_KEY || Boolean(token);
}
