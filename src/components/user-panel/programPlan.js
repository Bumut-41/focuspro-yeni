/**
 * 12 haftalık gelişim programı — İSKELET (TEST SÜRÜMÜ).
 *
 * İçerik ÖRNEKTİR: klinik içerik (egzersiz kütüphanesi, yaşam görevleri, test sonucuna göre
 * seçim kuralları) danışman onayıyla 2. aşamada gelecek. Şimdilik herkes aynı planı görür;
 * kişiselleştirme için `test` parametresi ayrıldı (A/T/I/H zayıf alanına göre ağırlık).
 *
 * Tekrar test haftaları: 6 ve 12 (öneri — onay bekliyor).
 */

const WEEK_TEMPLATES = [
  { title: "Tanışma", focus: "Programı ve egzersizleri tanıma", goal: "Her gün en az 1 egzersizi tamamlayın." },
  { title: "Temel odak", focus: "Kısa süreli dikkat", goal: "5 günü eksiksiz tamamlayın." },
  { title: "Sürdürülebilir dikkat", focus: "Dikkati daha uzun süre koruma", goal: "Egzersiz süresini günde 2 dk artırın." },
  { title: "Dürtü kontrolü", focus: "Beklemek ve doğru anda tepki vermek", goal: "Yanlış basmaları geçen haftaya göre azaltın." },
  { title: "Zamanlama", focus: "Hızlı ama doğru tepki", goal: "Tepki sürenizi korurken doğruluğu artırın." },
  { title: "Ara değerlendirme", focus: "6. hafta tekrar testi", goal: "Tekrar testini tamamlayın.", retest: true },
  { title: "Çeldiricilere direnç", focus: "Dikkat dağıtıcılar varken odakta kalma", goal: "Sesli ortamda 3 egzersiz tamamlayın." },
  { title: "Motor kontrol", focus: "Gereksiz hareketleri azaltma", goal: "Günlük nefes ve duruş egzersizini sürdürün." },
  { title: "Günlük yaşama aktarma", focus: "Öğrendiklerini okulda / işte kullanma", goal: "3 yaşam görevini tamamlayın." },
  { title: "Pekiştirme", focus: "Zor seviyede düzenli pratik", goal: "Zor seviyede 4 gün egzersiz." },
  { title: "Bağımsızlık", focus: "Kendi rutinini oluşturma", goal: "Kendi günlük planınızı yazın ve uygulayın." },
  { title: "Final değerlendirme", focus: "12. hafta tekrar testi", goal: "Final testini tamamlayın ve gelişiminizi inceleyin.", retest: true }
];

function dailyFor(n) {
  const level = n <= 4 ? "kolay" : n <= 8 ? "orta" : "zor";
  const minutes = n <= 4 ? 10 : n <= 8 ? 12 : 15;
  return [
    { kind: "Dijital egzersiz", title: `Odak oyunu (${level} seviye)`, minutes },
    { kind: "Yaşam görevi", title: n % 2 ? "20 dk ekransız tek iş çalışması" : "Günün 3 önceliğini yazma", minutes: 5 },
    { kind: "Kısa kontrol", title: "Bugünkü dikkat durumunu işaretle", minutes: 1 }
  ];
}

export function buildProgramPlan(test) {
  return {
    sample: true,
    basedOnTestId: test?.id ?? null,
    weeks: WEEK_TEMPLATES.map((w, i) => ({ n: i + 1, ...w, retest: Boolean(w.retest), daily: dailyFor(i + 1) }))
  };
}

/** Başlangıç tarihine göre 1–12 arası mevcut hafta; tarih yoksa null. */
export function currentProgramWeek(startDate, now = new Date()) {
  if (!startDate) return null;
  const days = Math.floor((now - new Date(startDate)) / 86_400_000);
  return Math.min(12, Math.max(1, Math.floor(days / 7) + 1));
}
