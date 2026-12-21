import { supabase } from "../lib/supabase.js";

/**
 * Kullanıcının kendi testlerinin özet listesi (puan / rapor YOK).
 * Kaynak: supabase/user-dashboard.sql → public.my_test_sessions()
 * Fonksiyon henüz kurulmadıysa { setupMissing: true } döner.
 */
export async function fetchMyTestSessions() {
  if (!supabase) return { rows: [], setupMissing: false };
  const { data, error } = await supabase.rpc("my_test_sessions");
  if (error) {
    const missing = /my_test_sessions|function .* does not exist|PGRST202/i.test(error.message || error.code || "");
    if (missing) return { rows: [], setupMissing: true };
    throw error;
  }
  return { rows: data ?? [], setupMissing: false };
}
