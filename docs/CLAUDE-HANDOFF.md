# FocusProLab — Claude / AI Devralma El Kitabı

**Amaç:** Bu projeyi Claude (veya başka bir ajan) devam ettirirken testin tüm safhalarına, skorlamaya, rapora ve altyapıya **hâkim** olsun; kör müdahale ile kırılmasın.

**Ürün:** FocusProLab — dikkat / zamanlama / dürtüsellik / motor kontrol ölçümü (MOXO-benzeri dört endeks), uzman paneli, PDF rapor, davet/kredi.

**Canlı:** Vite + React SPA → Vercel (`main`). Backend: Supabase (Auth, Postgres, Storage, Edge Functions).

**Aktif skor:** `ACTIVE_REPORT_SCORING_VERSION = "v4"` (`src/scoringVersion.js`). Kullanıcıya yalnızca V4; V1–V3 kodda karşılaştırma/araştırma için saklı.

---

## 0. Cursor DIŞI Claude’ye nasıl verilir?

Bu proje artık Cursor’a bağlı değil; **Claude uygulaması / Claude Code** ile geliştirilecek.

### A) Claude Code (bilgisayarda klasörle kod yazar — önerilen)

1. Claude Code’u kur / aç.  
2. Çalışma klasörü olarak bu proje kökünü ver:  
   `…/FocusPro-yeni`  
3. Claude otomatik `CLAUDE.md` okur; sen de ilk mesajda de:  
   `docs/CLAUDE-HANDOFF.md dosyasını oku, sonra …`  
4. Kod, git, terminal burada çalışır. Cursor gerekmez.

### B) Claude.ai Project (sohbet + bilgi yükleme)

1. [claude.ai](https://claude.ai) → **Projects** → yeni proje: `FocusProLab`.  
2. **Project knowledge**’a şunları yükle (en azından):  
   - `CLAUDE.md`  
   - `AGENTS.md`  
   - `docs/CLAUDE-HANDOFF.md`  
   - İstersen tüm `src/` ve `supabase/` (mümkünse zip / çoklu dosya)  
3. İlk mesaj:

```
Sen FocusProLab’ın tek geliştiricisisin. Yüklenen HANDOFF ve CLAUDE.md kurallarına uy.
Kod değişikliklerini net diff / tam dosya içeriği olarak ver; ben bilgisayardaki repoya uygulayacağım.
Görev: …
```

Not: Sadece sohbet kullanıyorsan Claude dosyaları senin diske yazmaz; çıktıyı sen kaydedersin. Kod yazdırıp kaydettirmek için **Claude Code (A)** daha doğru.

### C) GitHub

Repo: GitHub `main` (Vercel buradan deploy eder). Claude Code ile `git push` yapabilirsin; Claude.ai ile sen push edersin.

### İlk talimat (her iki yol)

```
Bu repo FocusProLab. Önce CLAUDE.md + docs/CLAUDE-HANDOFF.md + AGENTS.md oku.
Kırılgan kurallar: testQaMode bayraklarını canlıda açma; V4 ağırlıklarını / A-I-H ayrımını izinsiz değiştirme;
genel RT N ≠ faz RT toplamını “bug” sanıp düzeltme (dilim IQR beklenen);
faz section isimlerini rastgele değiştirme; complete_test_session overload çoğaltma.
Değişiklikten önce HANDOFF’taki “Nereye müdahale” tablosunu kullan.
Görev: …
```

---

## 1. Mimari özet

```
Tarayıcı (Vite/React)
  ├─ Test motoru: useAttentionTest + profiles + distractors
  ├─ Skor: metricsV4 ← metricsV3 (+ metrics.js A/I/H)
  ├─ Rapor: reportHelpers → pdfReport + reportClinical + i18n
  └─ Servisler: sessions / clients / invites / emailReport
         ↓
Supabase
  ├─ Auth + profiles.role
  ├─ test_sessions (logs, metrics, pdf_path)
  ├─ test_press_timelines
  ├─ test_invites, specialist_clients, krediler
  ├─ Storage bucket: reports
  └─ Edge: send-report-email, send-test-invite, register-account
```

| Katman | Giriş noktaları |
|--------|-----------------|
| Routing / shell | `src/App.jsx`, `src/main.jsx` |
| Auth / roller | `src/auth/AuthContext.jsx`, `src/lib/userRoles.js` |
| Test UI | `src/pages/TestFlowPage.jsx` |
| Test motoru | `src/useAttentionTest.js` |
| Profil / tempo / süre | `src/profiles.js` |
| Çeldirici | `src/distractorSchedule.js`, `src/distractors/**` |
| QA (kapalı tut) | `src/testQaMode.js` |
| Skor | `src/metrics.js` … `metricsV4.js`, `reportHelpers.js` |
| PDF | `src/pdfReport.js`, `src/i18n/reportPdfStrings.js` |
| Denetim | `src/lib/algorithmAudit.js` |

---

## 2. Roller ve paneller

| `profiles.role` | Yetki |
|-----------------|--------|
| `individual` | Kendi testleri, satın alma, otomatik rapor maili (akışa göre) |
| `psychologist` | Danışanlar, davet (kredi düşer), panelden rapor e-posta |
| `admin` | Yönetim paneli (oturumlar, başvurular, …) |
| `super_admin` | Admin + kredi/silme/promosyon/danışan tüm kayıtlar |

- Panel: `/panel` → `DashboardPage.jsx`
- Admin: `/admin/*` → `AdminPage.jsx`
- Test: `/test` → `TestFlowPage.jsx` (lazy)
- Davet: `/davet/:token` → `InvitePage.jsx`

---

## 3. Test akışı — safha safha (NEREDE / NASIL)

Kaynak: `TestFlowPage.jsx` `step` state + `useAttentionTest.js`.

| # | `step` | Ne olur | Müdahale dosyaları |
|---|--------|---------|-------------------|
| 1 | `form` | Bireysel: ad/doğum/cinsiyet. Psikolog: **danışan ara** → seç → Teste başla | `TestFlowPage.jsx`, `clients.js`, `SpecialistClientsPanel.jsx` (kayıt ayrı) |
| 2 | `prep` | Yönerge metinleri | `copy/testInstructions.js`, i18n `test.prep` |
| 3 | `spaceCheck` | Space / dokunma doğrulama | `TestFlowPage.jsx`, `useTouchTest.js` |
| 4 | `audioCheck` | Ses kontrolü | `TestFlowPage.jsx`, `AUDIO_CHECK_SOUND` |
| 5 | `guide` | Katılımcı rehberi (immersive) | `TestParticipantGuide.jsx` |
| 6 | `countdown` | 3-2-1 | `TestFlowPage.jsx` |
| 7 | `practiceRun` | ~30 sn pratik — **kaydedilmez** | `getPracticeProfile()` in `profiles.js` |
| 8 | `brief` | Ana teste geçiş metni | i18n / instructions |
| 9 | `countdown` | Ana test geri sayım | |
| 10 | `run` | Ana ölçüm | `useAttentionTest`, `profiles`, distractors |
| 11 | `thanks` | `saveTestSession` + PDF persist (+ mail kuralları) | `sessions.js`, `emailReport.js`, `persistSessionPdfs.js` |

**Immersive chrome:** `TestChromeContext` — guide/space/audio/countdown/run’da header gizlenir.

### 3.1 Profil süreleri ve geç yanıt eşiği

`src/profiles.js` → `PROFILES`:

| key | Süre | `lateResponseMs` | Blok özeti |
|-----|------|------------------|------------|
| `child` | 13 dk | 1000 ms | temel → sessiz gif → sadece ses → kombine → kapanış |
| `teen` | 15 dk | 900 ms | aynı mantık, 3’er dk pencereler |
| `adult` | 15 dk | 800 ms | aynı |

Blok içi tempo: yavaş → orta → hızlı (`ADULT_TEMPO` / `CHILD_TEMPO` / `TEEN_TEMPO`).

**Dikkat:** Faz etiketleri Türkçe (`sessiz gif`, `sadece ses`, …). `report/phaseBuckets.js` → `classifyPhaseSection` bunlara bağlı. İsmi değiştirirsen PDF faz kovaları + denetim kırılır.

### 3.2 Motor davranışları (`useAttentionTest`)

- Deterministik RNG: `random.js` (seed). Seed/algoritma değişirse geçmişle yeniden üretilebilirlik bozulur.
- Hedef: sabit üçgen + renk (oturum başında seçilir).
- Her deneme loglanır; Space/touch → `pressTimeline`.
- Çeldirici tavanları (yaklaşık): sessiz GIF ≤2, sesli GIF ≤1, solo ses sınırlı — `scheduleDistractors`.

### 3.3 Çeldirici alt sistem

| Tür | Klasör / API |
|-----|----------------|
| Sessiz GIF | `distractors/silent/` |
| Solo ses | `distractors/` + `soloSoundSchedule.js` |
| Kombine | `distractors/combined/` |
| Zamanlama sabitleri | `distractorTiming.js` |
| Takvim birleştirme | `distractorSchedule.js` |

Asset’ler: `public/distractors/`.

### 3.4 QA bayrakları — CANLIDA AÇMA

`src/testQaMode.js`:

- `DISTRACTOR_ONLY_QA`
- `DISTRACTOR_GIF_SECTIONS_QA`
- `DISTRACTOR_SECTIONS_ONLY_QA`

Hepsi **`false`** olmalı. `true` yapınca test kısalır / bölümler değişir → canlı kullanıcıya gitmesin.

---

## 4. Veri modeli (log)

### 4.1 Deneme (`logs[]` — `trialToLog`)

Önemli alanlar: `trialNumber`, `section`, `isTarget`, `responded`, `reactionTime`, `responseCount`, `onsetMs`/`offsetMs`, şekil/renk, `trialPresses`.

### 4.2 Basış çizelgesi (`pressTimeline[]`)

Her basış: `atMs`, `trialNumber`, `section`, `onScreen`, `errorType` (`none|late|multi|false_alarm|idle`), `isCorrectHit`, `reactionMs`, …

**H (motor) idle** için timeline şart. Yoksa idle=0; denetimde idle tarafı NOT VERIFIED olabilir.

### 4.3 Kayıt yolu

```
onDone(snapshot, target, timeline)
  → computeReportMetrics(...)  // her zaman V4
  → saveTestSession → RPC complete_test_session
  → deliverSessionReport / persistAllSessionPdfs
```

- Davetli test: `owner_id` = psikolog; kredi **davet oluştururken** düşer, test bitince tekrar düşmez.
- Storage yolu: `{owner_id}/{session_id}.pdf` (invite’da owner ≠ taker olabilir).

---

## 5. Skorlama (A / T / I / H)

### 5.1 Sürümler

| Sürüm | Dosya | Not |
|-------|-------|-----|
| V1 | `metrics.js` | Eski T (hız merkezli) |
| V2 | `metricsV2.js` | T + 450 ms hız + IQR |
| V3 | `metricsV3.js` | T = stabilite + geç; **hız puanı yok** |
| **V4** | `metricsV4.js` | Sayısal skor ≈ V3; rapor dili / bayraklar V4 |
| V5 | `metricsV5.js` | **Deneysel pilot** — rapor/kayıt/ACTIVE’e bağlı değil |

Kullanıcı yüzü: `reportHelpers.computeReportMetrics` → V4.

**V5 pilot (araştırma):** tempo bazlı T eşiği (yetişkin 700/650/600), A üç bileşen, H alt puanlar. Karşılaştırma: `V5PilotComparisonPanel` + `scoreComparisonV5.js`. Klinik norm üretmez; V4’ü değiştirmez.

### 5.2 Endeks mantığı (V4 / V3 T)

| Endeks | Ne ölçer | Kabaca formül |
|--------|----------|----------------|
| **A** | İhmal | `100 − (omissions/targets)×100` — FA A’ya girmez |
| **I** | Yanlış alarm (hedef dışı ilk tepki) | `100 − faRate×5` |
| **H** | Çoklu basış + boş ekran (idle) | FA H’ye **girmez** |
| **T** | Tutarlılık + zamanında yanıt | `0.55×stabilite + 0.45×geçOran` — **ortalama hız skorlanmaz** |
| Genel | | `0.30A + 0.25T + 0.30I + 0.15H` |

**Zamanında RT örneği:** hedef + yanıt + `0 < RT ≤ lateMs`. Sonra dilimde N≥4 ise **1.5×IQR** aykırı atılır.

### 5.3 Genel RT N ≠ faz RT toplamı (BİLİNÇLİ)

IQR **her dilimde kendi dağılımına** uygulanır. Aynı olay genel sete dahil, fazda `iqr_outlier` (veya tersi) olabilir → örn. 169/167.

**Denetim kuralı B (sabit — değiştirme):**

- Eşit N zorunlu değil.
- Farklar yalnızca `included ↔ iqr_outlier` ise → **RT_FILTER PASS**.
- Beklenmeyen gerekçe / faz dışı orphan → **FAIL**.
- Ledger yok → **NOT VERIFIED**.
- A/I/H ve puan hesabı **RT_FILTER’ın parçası değil** (ayrı gruplar).

Kod: `src/lib/algorithmAudit.js` → `compareOverallVsPhaseRt`, `RT_OVERALL_VS_PHASE_OK`.

---

## 6. Rapor / PDF — nereye dokunulur

| İhtiyaç | Dosya |
|---------|--------|
| Sayfa düzeni, kutular, ekler | `pdfReport.js` |
| Skor / faz serisi / matris | `reportHelpers.js` |
| Klinik metin, geçerlilik | `report/reportClinical.js` |
| Faz yorumları / çeldirici etiket | `report/phaseComments.js`, `report/scoreTiers.js` |
| Grafik PNG | `reportCharts.js` |
| TR/EN PDF metin | `i18n/reportPdfStrings.js` |
| IT PDF metin | `i18n/reportPdfIt.js` |
| Faz kovaları | `report/phaseBuckets.js` |

**T tanımı (kullanıcıya):** yalnızca tutarlılık + zamanında yanıt — V4 teknik notu kaldırıldı (bilinçli).

**Saklanan PDF vs canlı:** İndirme çoğu yerde log’dan V4 yeniden üretir. E-posta eki Storage dosyasını kullanır → metin değişince `ReportRefreshPanel` veya `npm run refresh-reports` ile toplu yenile.

Admin basış PDF’i (`*-admin.pdf`) **yalnızca admin** — danışana mail atma.

---

## 7. Uzman / davet / e-posta

| Özellik | Dosyalar |
|---------|----------|
| Danışan CRUD + ara + sil | `SpecialistClientsPanel.jsx`, `clients.js`, SQL `specialist-clients*.sql` |
| Süper admin tüm danışanlar | `AdminClientsPanel.jsx`, `/admin/danisanlar` |
| Davet oluştur / mail | `invites.js`, `PsychologistInvitesPanel`, Edge `send-test-invite` |
| Rapor mail | `emailReport.js`, Edge `send-report-email`, `docs/EMAIL_SETUP.md` |

Psikolog: test bitince PDF sisteme; mail panelden. Bireysel: akışta otomatik mail denemesi (`TestFlowPage` `shouldAutoEmail`).

---

## 8. Admin araçları

| Araç | Yol |
|------|-----|
| Algoritma doğrulama | `/admin/algoritma-dogrulama` → `AlgorithmAuditPanel` |
| Kayıtlı rapor yenile | aynı sayfa `ReportRefreshPanel` + `refreshStoredReports.js` |
| CLI yenileme | `npm run refresh-reports` (`SUPABASE_SERVICE_ROLE_KEY`) |
| Skor karşılaştırma V1–V4 | `ScoringComparisonPanel` |
| V5 pilot ↔ V4 | `V5PilotComparisonPanel` (`/admin/testler`) |
| Storage admin yazma | `supabase/admin-refresh-reports-storage.sql` (uygulanmış olmalı) |

---

## 9. Supabase

**Tablolar (çekirdek):** `profiles`, `test_sessions`, `test_press_timelines`, `test_invites`, `specialist_clients`, `credit_transactions`, satın alma / başvuru tabloları.

**Kritik SQL (overload tuzağı):**

- `complete_test_session` **tek imza** olmalı. İkinci overload → PostgREST PGRST203.
- Düzeltme referansı: `supabase/fix-complete-test-session-overload.sql`
- Debit varyantları: `individual-test-debit.sql`, `specialist-test-debit.sql` — dikkatli birleştir.

**Env (istemci):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`  
**Edge:** `RESEND_API_KEY`, `RESEND_FROM_EMAIL`

---

## 10. “Şunu değiştirmek istiyorum” haritası

| İstek | Önce oku / değiştir | Sakın |
|-------|---------------------|-------|
| Test süresi / tempo | `profiles.js` | Faz adlarını rastgele değiştirme |
| Geç yanıt eşiği | `lateResponseMs` profilde | Skor+PDF+audit aynı değeri kullanmalı |
| Çeldirici sıklığı / GIF | `distractors/**`, `distractorTiming.js` | QA bayraklarını açık bırakma |
| Pratik uzunluğu | `getPracticeProfile` | Pratiği `saveTestSession`’a bağlama |
| A/I/H formülü | `metrics.js` + V3/V4 yolları | FA→H veya late→A karıştırma; audit bozulur |
| T formülü / ağırlık | `metricsV3.js` (`TIMING_W_*`) | İzinsiz “hız puanı” geri ekleme; PDF metni ile çelişir |
| Genel ağırlık | `OVERALL_WEIGHTS` | Aktif sürüm V4; eski oturumlar için refresh düşün |
| Rapor metni / T tanımı | `reportPdfStrings.js` / It | |
| Faz grafikleri | `phaseBuckets.js`, `reportCharts.js` | |
| Danışan alanları | `specialist-clients*.sql` + `clients.js` + panel | |
| RT denetim kuralı | `algorithmAudit.js` | “N eşit olmalı”ya geri dönme (kural B) |
| Deploy | `main` push → Vercel | |

---

## 11. Kırılgan kurallar (checklist)

1. `testQaMode.js` canlıda hep `false`.
2. Kullanıcı skoru = V4; V1–V3’ü silme, karşılaştırma için duruyor.
3. Genel dahil RT ≠ faz toplamı beklenen olabilir → audit PASS (IQR flip).
4. A / I / H ayrımı (özellikle FA≠H, idle yalnız H).
5. `complete_test_session` overload çoğaltma.
6. Davet kredisi oluşturmada; complete’te ikinci debit yok.
7. `random.js` / distractor takvimi = yeniden üretilebilirlik.
8. Faz `section` string’leri = PDF kovaları.
9. `pressTimeline` olmadan H idle güvenilmez.
10. Storage path = `owner_id`.
11. Admin press PDF’i danışana gönderme.
12. Practice kaydedilmez.
13. PDF metin değişince Storage e-posta ekleri eski kalabilir → refresh.

---

## 12. Yerel komutlar

```bash
npm install
npm run dev          # geliştirme
npm run build        # Vercel ile aynı build
npm run check:security    # istemci sızıntısı / QA bayrak / RPC uyarı
npm run ci                # security + distractor + build
npm run refresh-reports   # service_role ile tüm PDF/metrik yenileme
npx supabase db query --linked -f supabase/....sql
```

Operasyon / güvenlik checklist: `docs/OPS-SECURITY.md`. CI: `.github/workflows/ci.yml` + `security.yml`.

---

## 13. Claude oturumu önerilen düzen

1. Bu dosya + `AGENTS.md` + `.cursor/rules/*` yüklü olsun.
2. Görev alınca **önce** §10 tablosundan dosyayı bul; kör global arama ile formül değiştirme.
3. Skor/algoritma değişikliği istenirse: formülü, PDF metnini, audit beklentisini ve (gerekirse) rapor refresh’i birlikte planla.
4. Test motoru değişikliğinde pratik vs ana test ayrımını doğrula.
5. Commit mesajında “why” yaz; kullanıcı istemeden force-push / amend yapma.

---

## 14. Son durum notları (2026-11)

- Aktif rapor V4; T açıklamasında V4 teknik cümle yok.
- RT_FILTER kural B sabit kabul edildi (GPT denetim tartışması kapandı).
- Danışan: telefon/adres/not, düzenle/sil, panelde RecordFilters arama; Test’te danışan ara.
- Kayıtlı raporlar toplu V4 yenilenebilir (`refresh-reports` / admin panel).

Bu belge güncellenmeli: skor formülü, faz yapısı veya RPC imzası değişince §5–§9’u revize et.

---

## Aralık 2026 — Claude ile yapılan değişiklikler (16.12.2026)

**ANA KURAL:** Hedefin çevresindeki yasak bölgeye (yükseklik %32–%68, genişlik %30–%70) hiçbir GIF / simge girmez. `scripts/check-decoys.mjs` + `validate-scenario` CI'da denetler.

### Hedef-benzeri simgeler (decoy) — `src/distractors/decoys/schedule.js`, `src/components/DecoyLayer.jsx`
- 17 mavi benzer simge (hedefin kendisi asla yok), hedefle aynı boyut (140 px), hedefin tam üstü/altı.
- Yalnızca GIF'li bloklarda (sessiz gif + sesli/sessiz gif); sadece ses, temel, kapanış ve pratikte YOK.
- Her 10 sn'de bir (GIF aralığı 4 sn × 2,5) → blok başına 18, test başına 36; süre deseni 8/8/4 sn.
- Üst/alt sırayla; kedi/koşan alt banttan geçerken alt yerine üst.
- Basışlarda `decoysOnScreen` loglanır; **skor (V4) değişmedi**. Yeni şekiller merkez uyaran havuzuna eklenmedi (sabit şekil sırası korunur).

### Yağış GIF'leri — `RAIN_GIF_KEYS` (constants.js), `public/distractors/yagis/`
- Ayrı yağış katmanı (SideRain) KALDIRILDI. Yağış = top gibi dikey düşen sessiz GIF (aynı hız/animasyon, 8 sn, kenar sütunu).
- Top'a özel tüm kurallar "her dikey GIF" için genellendi (`isVerticalKey`): yağan kenarda sabit GIF yok, yağış varken kedi/koşan yok.
- İki dikey GIF farklı kenarlarda aynı anda olabilir (iki kenardan yağış).
- Her yağış GIF'i test başına tam 3 kez (sessiz 2 + kombine 1). `scripts/check-rain-gifs.mjs` CI'da denetler.
- `RAIN_GIF_KEYS`, `DISTRACTOR_GIF_KEYS`'e EKLENMEZ (o liste sesli gif havuzu).

### Kararlaştırılan ama henüz yapılmayanlar (standartlaştırma)
1. Uyaranları test saatine çivile (kayma birikmesin); ergen süreleri 483/333/267 ms (boşluk 1617/1267/933, tur süresi korunur); RT'yi gerçek çizim karesinden ölç; her denemenin gerçek süresini logla.
2. Sekme/pencere ayrılmalarını algıla → **yalnızca raporda işaretle** (test kesilmez, skor değişmez).
3. Tüm GIF/sesleri test öncesi önden yükle; **dosyalar küçültülmeyecek**; hepsi inmeden test başlamaz.
4. "Hareketi azalt" konusu plandan çıkarıldı.
6. Cihaz farkları (tam ekran, asgari ekran, cihaz kaydı) — konuşulacak.

---

## V6 — aktif test temposu + deneysel V6 puanlama (16.12.2026)

**İsimlendirme:** "V6" hem yeni test temposu (senaryo) hem yeni deneysel puanlama. Kullanıcıya giden rapor **V4** kalır.

### V6 tempo (AKTİF) — `src/profiles.js` → `PROFILES_V6`
| Grup | Görünme (yavaş/orta/hızlı) | Boş ekran | SOA |
|---|---|---|---|
| 6–9 (`child_6_9`) | 500/400/300 | 1700/1400/1100 | 2200/1800/1400 |
| 10–12 (`child_10_12`) | 450/350/250 | 1550/1250/1000 | 2000/1600/1250 |
| 13–17 (`teen`) | 400/300/**217** | 1500/1100/**833** | 1900/1400/1050 |
| 18+ (`adult`) | 350/250/**183** | 1450/1050/**767** | 1800/1300/950 |
Kalın: danışan önerisi 220/830 ve 180/770'in 60 Hz kare uyumlu karşılığı (SOA korunur).
- Bölüm yapısı, süreler, GIF / ses / simge / yağış zamanları V5 ile aynı. Pratik de kişinin V6 temposunu kullanır.
- Çocuk iki bant, ikisinin de `key`i **"child"** (onay, filtre, norm, etiket mantığı bozulmasın); bant `variantKey`.
- `getProfile(key, { age, scenario })` — varsayılan aktif (v6). Çocukta bant yaşa göre.
- Oturum `metrics.scenarioVersion` ("v6") + `metrics.profileVariant` kaydedilir (DB şeması değişmedi).
- **Kayıtlı oturum açarken her zaman `getProfileForSession(session)`** kullan: etiket yoksa oturum V5 tempodur.
- Rapor yenileme (`refreshStoredReports`, `scripts/refresh-all-reports.mjs`) `scenarioVersion`'ı korur — silme!
- `PROFILES_V5` eski tempo; eski oturumların doğru açılması için SİLİNMEZ.

### V6 puanlama (DENEYSEL, yönetici paneli) — `src/metricsV6.js`
- V6 = V5 hesabı + yaş bandı × tempo geç yanıt eşiği:
  6–9: 950/900/850 · 10–12: 850/800/750 · 13–17: 750/700/650 · 18+: 650/600/550 ms.
- Geç yanıt ihmal sayılmaz → yalnızca **T** değişir (A/I/H = V5).
- V6 yaş bandı danışmanın sınırı (6–9); V3/V4 `ageBandKey` 7–9 kullanır — bilinçli fark.
- Yönetici → Testler: **V6PilotComparisonPanel** (V4·V5·V6 yan yana, test temposu sütunu, CSV, V6 PDF).
- PDF: `downloadPdf({ scoringVersion: "v6" })` (`downloadV6ExperimentalReport`). E-posta/Storage hâlâ V4.

---

## V6.1 — aktif tempo (21.12.2026)
Karar (Barış): V6'da şekiller çok kısa görünüyordu → **yalnızca görünme süresi** uzadı; SOA (gelme sıklığı) V6 ile aynı.
Her grup kendi V6 öncesi görünme süresine döndü:
| Grup | Görünme (y/o/h) | SOA (V6 ile aynı) |
|---|---|---|
| 6–9 | 550/450/350 | 2200/1800/1400 (V5 çocuk ile birebir aynı) |
| 10–12 | 550/450/350 | 2000/1600/1250 |
| 13–17 | 483/333/267 | 1900/1400/1050 |
| 18+ | 400/300/250 | 1800/1300/950 |
- `PROFILES_V61`, `ACTIVE_SCENARIO_VERSION = "v6.1"`. `PROFILES_V6` 16–21.12 testleri için SİLİNMEZ.
- `isV6Family()` — V6 puanlama eşikleri ve V6 paneli v6 + v6.1'i kapsar.

---

## Asıl rapor V6 + tempo adı "V6" (21.12.2026)
- **Tempo adı:** kullanıcıya gösterilen ad **"V6"** (`scenarioDisplayName`). Dahili etiketler değişmedi:
  `v6.1` = aktif V6 tempo · `v6` = 16–21.12 ilk V6 (kısa görünme, "V6 (ilk)") · etiketsiz = V5.
- **Asıl rapor:** `ACTIVE_REPORT_SCORING_VERSION = "v6"`. Sürümü TESTİN TEMPOSU belirler:
  `reportScoringVersionForProfile(profile)` → V6 tempolu test (v6/v6.1) = **V6**, daha eski = **V4**.
  Eski danışan raporları "Test raporu" düğmesiyle yeniden üretilse bile V4 kalır.
- Kayıtlı skor (`metrics`), PDF puan kutuları, radar, faz tabloları, klinik yorumlar, e-posta/Storage PDF'i
  hep aynı sürümü kullanır: `computeReportDetailedMetrics(..., profile)`. `metrics.scoringVersion` yazılır.
- Yönetici → Testler satırı: Test raporu (asıl) · V4 PDF · V5 PDF · V6 PDF (karşılaştırma indirmeleri).
- `algorithmAudit` bilinçli olarak V4'te kaldı (denetim aracı).

## V6.2 tempo (22.12.2026) — aktif

- Kullanıcı isteği: simgeler hâlâ hızlı → görünme süresi V6.1'den ~%55 uzun (üç adımda yavaşlatıldı; 60 Hz kare katı). SOA DEĞİŞMEDİ.
- `PROFILES_V62`, `ACTIVE_SCENARIO_VERSION = "v6.2"`. `PROFILES_V61` (21–22.12 testleri) SİLİNMEZ.
- Görünme (yavaş/orta/hızlı, ms): 6–9 850/700/550 · 10–12 850/700/550 · ergen 750/533/417 · yetişkin 617/467/400.
- Kullanıcıya adı yine "V6"; `v6.1` → "V6 (21–22 Ara)". V6 puanlama (geç eşikleri) aynı.

## 24.12.2026 — üst/alt simge + geçersiz test raporu

- Üst/alt simgelerden (decoys) hedefle AYNI şekil olan iki renk tonu (`acik-mavi`, `lacivert` = dolu yukarı üçgen) çıkarıldı → 15 simge döngüde. Tempo/puanlama aynı (v6.2 etiketi korunur).
- Geçersiz test PDF'i (`buildInvalidDocDefinition`): puan / geçerlilik endeksi / yüzde GÖSTERİLMEZ, "V6 DENEYSEL" başlığı yok.
  Başlık "GEÇERLİ SONUÇ ALINAMADI", sade neden (`validity.level1Codes` → `invalidReason_*`) + "Ne yapmalı" önerisi. TR/EN/IT.

## 24.12.2026 — Süper admin "Gözünden gör" (salt okunur)

- Admin → Kullanıcılar satırında (yalnızca super_admin) "Gözünden gör" → `/kullanici-gorunumu/:id` (`src/pages/ViewAsUserPage.jsx`).
- Veri tek RPC: `admin_view_user(p_user)` (`supabase/super-admin-view-user.sql`, security definer, `is_super_admin()` şart; davet token'ı verilmez).
- Bireysel → `IndividualPanel viewAs={data}` (düğmeler gizli, profil kilitli, şifre yok). Uzman → salt okunur tablolar. Altta "Yönetici bilgisi" (son giriş, kredi hareketleri).
- Kullanıcının oturumuna/şifresine dokunulmaz (gerçek "login as" YOK).

## 28.12.2026 — "Gözünden gör" birebir (site geneli, salt okunur)

- `src/lib/viewAs.js`: görüntüleme açıkken Supabase istemcisinde insert/update/upsert/delete, okuma dışı RPC'ler,
  edge fonksiyonları, storage yükleme/silme ve `auth.updateUser` KAPALI (VIEW_AS_READONLY). Kapatınca eski hâline döner.
- `AuthContext`: `beginViewAs(id)` / `endViewAs()`; görüntülemede `user/profile/credits/isPsychologist` hedef kullanıcının,
  `realProfile/realIsSuperAdmin` gerçek oturum. Sayfa yenilense de sessionStorage ile sürer (yalnızca gerçek super_admin).
- Servisler (`fetchMySessions`, `fetchMyClients`, `fetchMyInvites`, satın almalar, `fetchMyTestSessions`) görüntülemede
  `admin_view_user` kopyasından okur. `/test` görüntülemede kapalı. Üstte `ViewAsBar` (Yönetici bilgisi + Kapat).
- `admin_view_user` → `sessions` (panel sütunları; hedefin gerçekten görebildiği satırlar, pg_policies'e göre). SQL YENİDEN çalıştırılmalı.

## 29.12.2026 — Uzman da davetle test çözebilir

- `supabase/invite-allow-specialist.sql`: `accept_test_invite` artık individual + psychologist kabul eder (admin hayır).
  `get_active_invite_for_user` değişmedi (e-postadan otomatik bağlama yalnız bireysel).
- `TestFlowPage`: uzmanda davet akışı yalnızca token (URL/depo) varken; bağlantısız /test = uzmanın kendi danışan testi.
- `parseRpcError`: P0001 → mesajdaki kod da eşlenir (davet sayfasında ham kod görünmez).

## 29.12.2026 — Uzman paneli alt menü

- `DashboardPage` (yalnız psychologist): karşılama kartının altında sekmeler — Genel bakış · Danışanlarım · Test davetleri ·
  Danışan testleri · Satın almalarım (`SPEC_TABS`, adres `#danisanlar` vb.). Genel bakışta tıklanabilir sayı kutuları.
  Admin / bireysel görünümü değişmedi.

## 29.12.2026 — Yönetim alt menü

- `AdminPage`: solda gruplu, yapışkan menü (Genel · Kullanıcılar · Testler · Satışlar · Başvurular ve mesajlar), her alt sayfada görünür; 4 Temel Analiz / Algoritma doğrulama menüde yok (adresle açılır);
  `/admin` = tıklanabilir sayı kutuları. Dar ekranda menü üstte yatay kayar. Bölüm adresleri ve içerikleri aynı.

## 29.12.2026 — Kurtarılan raporlar (Enver Bayatlı silme olayı)

- 28.12'de Enver Bayatlı hesabındaki TÜM testler (48 gerçek davet testi dahil) yanlışlıkla silindi; Free plan → yedek yok.
- Saklı PDF'ler (reports/385a4272…/) `supabase/recover-enver-reports-to-baris.sql` ile Barış Umut UZMAN hesabına
  (bd532a77…) "Kurtarılan rapor — tarih" olarak bağlandı: aynı test kimliği, `profile_key = 'recovered'`, `metrics.recovered = true`,
  logs boş. Yeni storage politikası `reports_session_owner_select` (kayıt sahibi pdf_path'i okuyabilir).
- Kod: `isRecoveredSession` → rapor yeniden üretilmez, saklı PDF açılır (dashboard + admin indirmeleri); e-posta düğmesi gizli.
- DERS: silme SQL'i davet testlerini asla kapsamamalı; silmeden önce satırları kullanıcıyla tek tek doğrula.

## 30.12.2026 — Tanıtım videosu

- `public/video/focusprolab-tanitim.mp4` (85 sn, 2,9 MB, faststart). `TestFlowPage`: form → prep → tuş kontrolü → ses kontrolü → `introVideo` (Türkçede "30 sn deneme yönergesi" (`guide`) YERİNE) → alıştırma …
  Yalnızca `locale === "tr"` (video Türkçe); diğer dillerde atlanır. ZORUNLU: geç düğmesi yok, ileri sarma/hız değiştirme engelli; "Devam et" yalnızca video sonuna kadar izlenince açılır. Pratik ve puanlama etkilenmez.

## 30.12.2026 — Güvenlik sıkılaştırma

- `supabase/security-hardening-2026-12-30.sql`: handle_new_user rol beyaz listesi (individual/psychologist);
  `guard_profile_update` (istemci test_credits/role değiştiremez; rol yalnız ilk profil tamamlamada); `guard_session_update`
  (owner/taker/invite/logs/target/katılımcı alanları istemciden değişmez); test_sessions doğrudan INSERT kapalı;
  purchase_test_credits yalnız admin; hassas RPC'ler anon'dan geri alındı; storage boyut/tür sınırı.
- `vercel.json`: Content-Security-Policy + COOP. `npm audit fix` (react-router).
- AÇIK KONULAR: satın alma RPC'leri ödeme doğrulamadan kredi veriyor (ödeme altyapısı yok); register-account e-posta onayı
  olmadan hesap açıyor (email_confirm: true) ve CAPTCHA yok; iletişim/başvuru formları anonim (spam) — CAPTCHA önerilir.

## 30.12.2026 — Robot koruması (Cloudflare Turnstile)

- `src/components/TurnstileBox.jsx` (görünmez; `VITE_TURNSTILE_SITE_KEY` yoksa hiçbir şey yapmaz) — kayıt, iletişim, kurumsal başvuru, uzman başvurusu.
- Formlar artık `submit-public-form` edge fonksiyonuna gider (jeton doğrulama + alan beyaz listesi + service role insert).
  `register-account` da jetonu doğrular. Sunucu gizli anahtarı: Supabase secret `TURNSTILE_SECRET_KEY` (yoksa doğrulama atlanır).
- Sıra: (1) edge fonksiyonları yayınla, (2) site, (3) anahtarlar, (4) `supabase/public-forms-via-function.sql` (doğrudan insert kapat).
- CSP'ye challenges.cloudflare.com eklendi (script/frame/connect).

## 30.12.2026 — GitHub otomasyonu (Supabase)

- `.github/workflows/supabase-deploy.yml`: main'e push → değişen edge fonksiyonları `supabase functions deploy` (register-account `--no-verify-jwt`),
  yeni `supabase/migrations/*.sql` → `supabase db push`. Elle çalıştırma: Actions → "Supabase yayını" → Run workflow.
- Secrets (GitHub): SUPABASE_ACCESS_TOKEN, SUPABASE_DB_PASSWORD. Yayındaki 4 fonksiyon repo ile birebir aynı (30.12 kontrol edildi).
- KURAL: Yeni DB değişikliği = yeni migration dosyası (`docs/MIGRATIONS.md`). Supabase panelinden elle SQL artık istisna.

### 30.12.2026 — Tanıtım videosu EN/IT
- `INTRO_VIDEO_BY_LOCALE` (TestFlowPage): tr → `focusprolab-tanitim.mp4`, en → `-en.mp4` (88 sn), it → `-it.mp4` (99 sn). Hepsi faststart.
- Üç dilde de video zorunlu, 30 sn yönergesinin yerine geliyor; video bitince alıştırma başlıyor. Videosu olmayan dilde eski yönerge gösterilir.

### 31.12.2026 — Çeldirici klinik bayrak kuralı
- `distractorItemFlagWorthy` (reportClinical.js): bölüm turuncu/kırmızıysa bayrak; sarıysa (hafif, 3–12 puan düşüş) yalnız düşen bir endeks 85'in (`DISTRACTOR_FLAG_MIN_SCORE`) altına inmişse bayrak.
- `buildDistractorAnalysisFriendly` artık `flagAffected` de döndürüyor; `buildClinicalFlags` bunu kullanıyor (yoksa `anyAffected`'e düşer). Sayfa 7'deki "hafif etkilenme" metinleri ve `anyAffected` aynen duruyor.

### 31.12.2026 — Karşılaştırma panelleri taşındı
- V6/V5 pilot + ScoringComparisonPanel artık `/admin/testler`de değil, gizli `/admin/algoritma-dogrulama` sayfasında (tüm oturumlarla).
- 31.12.2026: "Algoritma doğrulama" süper admin menüsüne (Testler grubu) geri eklendi.

### 31.12.2026 — PDF grafik tasarımı (içerik aynı)
- `reportCharts.js`: grafikler 3x çözünürlükte (`CHART_PIXEL_RATIO`), beyaz kart zemini (sayfa filigranı arkadan görünmez), düz iki satırlı faz etiketleri (ad + süre), puanlar nokta üstünde kutu içinde, sade ızgara, 100'deki çizgi kesilmiyor (`clip:false`).
- İçerik değişmedi: aynı veri, norm bandı, norm ortalaması, 0–100 ölçek, aynı lejant. Tek endeks grafiğinde katılımcı çizgisi düz (kesikli yalnız dört endeksli grafikte). Radar değişmedi.
