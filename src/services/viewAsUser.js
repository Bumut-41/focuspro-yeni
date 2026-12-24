import { supabase } from "../lib/supabase.js";

/**
 * Süper admin — seçilen kullanıcının panel verisi (SALT OKUNUR).
 * supabase/super-admin-view-user.sql çalıştırılmamışsa { setupMissing: true }.
 */
export async function fetchUserView(userId) {
  const { data, error } = await supabase.rpc("admin_view_user", { p_user: userId });
  if (error) {
    const m = `${error.code ?? ""} ${error.message ?? ""}`;
    if (/PGRST202|42883|could not find the function|does not exist/i.test(m)) return { setupMissing: true, data: null };
    if (/forbidden|42501/i.test(m)) return { forbidden: true, data: null };
    if (/not_found|P0002/i.test(m)) return { notFound: true, data: null };
    throw error;
  }
  return { data };
}
