// 30.12.2026 — Herkese açık formlar (iletişim, kurumsal başvuru, uzman başvurusu) robot korumalı kayıt.
// Cloudflare Turnstile jetonu sunucuda doğrulanır; geçerse service role ile yalnızca izinli alanlar eklenir.
// Gizli anahtar: Supabase → Edge Functions → Secrets → TURNSTILE_SECRET_KEY (yoksa doğrulama atlanır; kurulum geçişi için).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

async function verifyTurnstile(token: string, ip: string | null) {
  const secret = Deno.env.get("TURNSTILE_SECRET_KEY");
  if (!secret) return { ok: true, skipped: true };
  if (!token) return { ok: false };
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
  const data = await r.json().catch(() => ({}));
  return { ok: Boolean(data?.success) };
}

const str = (v: unknown, max: number) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s ? s.slice(0, max) : null;
};
const int = (v: unknown) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : null);
const strArr = (v: unknown, maxItems = 20) =>
  Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, maxItems).map((x) => x.slice(0, 120)) : [];
const email = (v: unknown) => {
  const s = str(v, 160);
  return s && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s) ? s : null;
};

function buildRow(kind: string, d: Record<string, unknown>) {
  if (kind === "contact") {
    const row = {
      full_name: str(d.full_name, 120),
      email: email(d.email),
      phone: str(d.phone, 40),
      profession: str(d.profession, 120),
      organization: str(d.organization, 160),
      location: str(d.location, 120),
      subject: str(d.subject, 80),
      message: str(d.message, 5000)
    };
    if (!row.full_name || !row.email || !row.subject || !row.message) return null;
    return { table: "contact_messages", row };
  }
  if (kind === "corporate") {
    const row = {
      organization_name: str(d.organization_name, 200),
      contact_name: str(d.contact_name, 120),
      role: str(d.role, 120),
      phone: str(d.phone, 40),
      email: email(d.email),
      country_code: str(d.country_code, 8),
      city: str(d.city, 80),
      institution_type: str(d.institution_type, 80),
      expert_count: int(d.expert_count),
      monthly_clients: int(d.monthly_clients),
      message: str(d.message, 5000)
    };
    if (!row.organization_name || !row.contact_name || !row.role || !row.phone || !row.email || !row.country_code || !row.city || !row.institution_type) return null;
    return { table: "corporate_applications", row };
  }
  if (kind === "specialist") {
    const docPath = (v: unknown) => {
      const s = str(v, 300);
      return s && /^applications\/[0-9a-f-]{36}\/[a-z_-]+\.[a-z0-9]{2,5}$/i.test(s) ? s : null;
    };
    const row = {
      full_name: str(d.full_name, 120),
      email: email(d.email),
      phone: str(d.phone, 40),
      city: str(d.city, 80),
      birth_date: str(d.birth_date, 10),
      professions: strArr(d.professions),
      profession_other: str(d.profession_other, 200),
      university: str(d.university, 200),
      department: str(d.department, 200),
      graduation_year: int(d.graduation_year),
      postgraduate: str(d.postgraduate, 300),
      workplace: str(d.workplace, 300),
      experience: str(d.experience, 300),
      practice_areas: str(d.practice_areas, 1000),
      diploma_path: docPath(d.diploma_path),
      certificate_path: docPath(d.certificate_path),
      purposes: strArr(d.purposes),
      purpose_other: str(d.purpose_other, 300),
      heard_from: str(d.heard_from, 80),
      heard_other: str(d.heard_other, 200),
      motivation: str(d.motivation, 5000)
    };
    if (!row.full_name || !row.email || !row.phone || !row.diploma_path || !row.certificate_path) return null;
    return { table: "specialist_applications", row };
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) return json({ error: "server_misconfigured" }, 500);

    const raw = await req.text();
    if (raw.length > 60_000) return json({ error: "too_large" }, 413);
    const body = JSON.parse(raw || "{}");
    const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

    const captcha = await verifyTurnstile(String(body?.turnstileToken || ""), ip);
    if (!captcha.ok) return json({ error: "captcha_failed" }, 403);

    const built = buildRow(String(body?.kind || ""), (body?.data ?? {}) as Record<string, unknown>);
    if (!built) return json({ error: "invalid_form" }, 400);

    const admin = createClient(supabaseUrl, serviceKey);
    const { error } = await admin.from(built.table).insert(built.row);
    if (error) return json({ error: "save_failed" }, 500);
    return json({ ok: true });
  } catch (_e) {
    return json({ error: "unexpected" }, 500);
  }
});
