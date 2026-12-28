/**
 * Süper admin — "Kullanıcının gözünden gör" (SALT OKUNUR, 28.12.2026).
 *
 * Süper admin bir kullanıcıyı seçince sitenin tamamı (üst menü, /panel, satın alma sayfası …)
 * o kullanıcı girmiş gibi görünür. Gerçek oturum süper adminde kalır; kullanıcının şifresine /
 * oturumuna dokunulmaz.
 *
 * Güvenlik: görüntüleme açıkken Supabase istemcisinde HER yazma kapatılır
 * (insert / update / upsert / delete, dosya yükleme/silme, e-posta fonksiyonları ve okuma dışı RPC'ler).
 * Panellerin "benim verim" okumaları, admin_view_user RPC'sinden gelen kopyadan verilir.
 */
import { supabase } from "./supabase.js";

const STORAGE_KEY = "fp.viewAsUserId";
export const VIEW_AS_READONLY_MESSAGE = "Salt okunur görüntüleme: bu ekranda işlem yapılamaz.";

/** Görüntüleme sırasında çağrılmasına izin verilen (yalnızca okuyan) RPC'ler. */
const READ_ONLY_RPCS = new Set([
  "admin_view_user",
  "get_invite_by_token",
  "get_individual_purchase_quota",
  "validate_promo_code",
  "admin_list_profiles"
]);

let state = { data: null };
let originals = null;
const listeners = new Set();

function readOnlyError() {
  const err = new Error(VIEW_AS_READONLY_MESSAGE);
  err.code = "VIEW_AS_READONLY";
  return err;
}

/* Supabase sorgusu gibi davranan, her zaman hata döndüren nesne (zincirleme + await desteği). */
function rejectingQuery() {
  const result = { data: null, error: readOnlyError(), count: null, status: 403 };
  const handler = {
    get(_t, prop) {
      if (prop === "then") return (resolve, reject) => Promise.resolve(result).then(resolve, reject);
      if (prop === "catch") return (fn) => Promise.resolve(result).catch(fn);
      if (prop === "finally") return (fn) => Promise.resolve(result).finally(fn);
      return () => proxy;
    }
  };
  const proxy = new Proxy({}, handler);
  return proxy;
}

function lockClient() {
  if (!supabase || originals) return;
  originals = {
    from: supabase.from.bind(supabase),
    rpc: supabase.rpc.bind(supabase),
    storageFrom: supabase.storage.from.bind(supabase.storage),
    hadOwnUpdateUser: Object.prototype.hasOwnProperty.call(supabase.auth, "updateUser"),
    updateUser: supabase.auth.updateUser
  };
  // Gerçek oturum süper adminin: şifre/e-posta değişikliği ONUN hesabına gider → kapat.
  supabase.auth.updateUser = async () => ({ data: { user: null }, error: readOnlyError() });
  supabase.from = (table) => {
    const builder = originals.from(table);
    for (const m of ["insert", "update", "upsert", "delete"]) builder[m] = () => rejectingQuery();
    return builder;
  };
  supabase.rpc = (fn, ...args) => (READ_ONLY_RPCS.has(fn) ? originals.rpc(fn, ...args) : rejectingQuery());
  // supabase.functions her erişimde yeni nesne döndüren bir getter → örneğe kendi özelliğimizi koyarız.
  const blockedFunctions = { invoke: async () => ({ data: null, error: readOnlyError() }), setAuth() {} };
  Object.defineProperty(supabase, "functions", { configurable: true, get: () => blockedFunctions });
  supabase.storage.from = (bucket) => {
    const b = originals.storageFrom(bucket);
    for (const m of ["upload", "update", "remove", "move", "copy"]) b[m] = async () => ({ data: null, error: readOnlyError() });
    return b;
  };
}

function unlockClient() {
  if (!supabase || !originals) return;
  // from / rpc / storage.from prototip metotları: kendi özelliğimizi silince asılları geri gelir.
  delete supabase.from;
  delete supabase.rpc;
  delete supabase.functions; // prototip getter'ı geri gelir
  if (originals.hadOwnUpdateUser) supabase.auth.updateUser = originals.updateUser;
  else delete supabase.auth.updateUser;
  delete supabase.storage.from;
  originals = null;
}

function emit() {
  for (const fn of listeners) fn(state.data);
}

export function subscribeViewAs(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function isViewAs() {
  return Boolean(state.data);
}

/** admin_view_user verisi (yoksa null). */
export function getViewAs() {
  return state.data;
}

export function savedViewAsUserId() {
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Görüntülemeyi başlatır: veriyi saklar, istemcide yazmaları kapatır. */
export function startViewAs(data) {
  state = { data };
  lockClient();
  try {
    sessionStorage.setItem(STORAGE_KEY, data?.profile?.id ?? "");
  } catch {
    /* tarayıcı depolaması yoksa sorun değil */
  }
  emit();
}

export function stopViewAs() {
  state = { data: null };
  unlockClient();
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* yok say */
  }
  emit();
}
