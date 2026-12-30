# Veritabanı değişiklikleri (migrations)

30.12.2026'dan itibaren her veritabanı değişikliği buraya **yeni bir dosya** olarak eklenir:

    supabase/migrations/YYYYMMDDHHMMSS_kisa_aciklama.sql   (ör. 20261230120000_email_verification.sql)

`main`'e birleşince `.github/workflows/supabase-deploy.yml` bunu Supabase'e otomatik uygular (`supabase db push`).
Uygulanmış bir dosya bir daha değiştirilmez; düzeltme gerekirse yeni bir dosya eklenir.
Eski tek seferlik dosyalar (supabase/*.sql) tarih kaydı olarak kalır; yeniden çalıştırılmaz.
Tehlikeli değişiklikler (silme, toplu güncelleme) yine kullanıcı onayı olmadan main'e alınmaz.
