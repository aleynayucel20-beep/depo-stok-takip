-- =====================================================================
-- Mobil Depo ve Stok Takip Sistemi — 04: Örnek (sentetik) veri ve test hesapları
-- Gerçek kişi verisi DEĞİLDİR (kılavuz §8: sentetik veri ve ayrı test hesabı).
--
-- Giriş mantığı: Kimlik kartındaki QR kodun içeriği  <KART KODU>.<GİZLİ ANAHTAR>
--   Supabase Auth e-postası = <kart kodu küçük harf>@depo.local
--   Supabase Auth şifresi   = <gizli anahtar>
-- Test kartlarının QR görselleri: docs/test_kartlari.pdf
-- Ders bittikten sonra bu test hesaplarının şifrelerini değiştirin.
-- =====================================================================

-- ---------- Depolar ----------
insert into public.depo (depo_adi) values ('Depo 1'), ('Depo 2'), ('Depo 3');

-- ---------- Kullanıcılar (D1) ----------
insert into public.kullanici (ad_soyad, kullanici_adi, qr_kod, rol, aktif_mi) values
  ('Ahmet Yılmaz', 'ahmet.yilmaz', 'PRS-001', 'personel', true),
  ('Ayşe Demir',   'ayse.demir',   'PRS-002', 'personel', true),
  ('Mehmet Kaya',  'mehmet.kaya',  'SRM-001', 'sorumlu',  true),
  ('Ali Pasif',    'ali.pasif',    'PRS-099', 'personel', false);   -- 2.3 satır 11 testi

-- Depo yetkileri: Ahmet → Depo 1, Depo 2 · Ayşe → Depo 2, Depo 3 · Ali (pasif) → Depo 1
-- Depo sorumlusu tüm depoları görür (rol = sorumlu).
insert into public.kullanici_depo_yetki (kullanici_id, depo_id)
select k.kullanici_id, d.depo_id
from (values ('PRS-001', 'Depo 1'), ('PRS-001', 'Depo 2'),
             ('PRS-002', 'Depo 2'), ('PRS-002', 'Depo 3'),
             ('PRS-099', 'Depo 1')) v(kart, depo)
join public.kullanici k on k.qr_kod = v.kart
join public.depo d on d.depo_adi = v.depo;

-- ---------- Ürünler (D2) ----------
insert into public.urun (urun_kodu, urun_adi, birim, kritik_seviye) values
  ('VID-M8',    'M8 cıvata',                'ADET', 50),
  ('VID-M10',   'M10 cıvata',               'ADET', 40),
  ('SOM-M8',    'M8 somun',                 'ADET', 50),
  ('RUL-6204',  '6204 rulman',              'ADET', 10),
  ('KAB-NYA25', 'NYA 2,5 mm² kablo',        'M',    100),
  ('BOY-RAL7035','RAL 7035 toz boya',       'KG',   25),
  ('YAG-HID46', 'Hidrolik yağ ISO 46',      'LT',   40),
  ('SAC-DKP2',  '2 mm DKP sac levha',       'ADET', 20),
  ('ELD-NIT',   'Nitril iş eldiveni',       'ADET', 30),
  ('KOL-KRT60', 'Koli 60x40x40',            'ADET', 25);

-- ---------- Açılış stoğu (D3) — hareket geçmişiyle tutarlı olsun diye giriş kaydı da açılır (D4) ----------
with acilis(kod, depo, miktar, kart) as (values
  ('VID-M8',     'Depo 1', 120, 'PRS-001'), ('VID-M8',     'Depo 2',  20, 'PRS-001'),
  ('VID-M10',    'Depo 1',  60, 'PRS-001'), ('SOM-M8',     'Depo 1', 200, 'PRS-001'),
  ('RUL-6204',   'Depo 2',  12, 'PRS-001'), ('RUL-6204',   'Depo 3',   4, 'PRS-002'),
  ('KAB-NYA25',  'Depo 2', 350, 'PRS-002'), ('BOY-RAL7035','Depo 3',  80, 'PRS-002'),
  ('YAG-HID46',  'Depo 3',  35, 'PRS-002'), ('SAC-DKP2',   'Depo 1',  45, 'PRS-001'),
  ('ELD-NIT',    'Depo 2', 150, 'PRS-002'), ('KOL-KRT60',  'Depo 3',  60, 'PRS-002')
), ek as (
  insert into public.stok (urun_id, depo_id, miktar)
  select u.urun_id, d.depo_id, a.miktar
  from acilis a join public.urun u on u.urun_kodu = a.kod join public.depo d on d.depo_adi = a.depo
  returning urun_id, depo_id, miktar
)
insert into public.stok_hareketi (islem_no, hareket_turu, urun_id, hedef_depo_id, miktar, durum, aciklama, kullanici_id)
select 'ACILIS-' || ek.urun_id || '-' || ek.depo_id, 'giriş', ek.urun_id, ek.depo_id, ek.miktar,
       'tamamlandı', 'Açılış stoğu', k.kullanici_id
from ek
join public.urun u on u.urun_id = ek.urun_id
join public.depo d on d.depo_id = ek.depo_id
join acilis a on a.kod = u.urun_kodu and a.depo = d.depo_adi
join public.kullanici k on k.qr_kod = a.kart;

-- ---------- Supabase Auth test hesapları ----------
-- Bu blok Supabase SQL Editor'de çalışır. Hata verirse hesapları elle açın:
-- Authentication > Users > Add user > "Create new user" (Auto Confirm işaretli),
-- e-posta ve şifreyi aşağıdaki tablodan girin.
do $$
declare
  r record;
  v_id uuid;
begin
  for r in select * from (values
      ('prs-001@depo.local', '76KQH4XBLXSqkejN'),
      ('prs-002@depo.local', 'TCvAr7rq4xOCdO5o'),
      ('srm-001@depo.local', 'Ty7rV2BrWOO55Qdc'),
      ('prs-099@depo.local', 'PKjiGq6yDRNnT9bQ')) t(email, sifre)
  loop
    if exists (select 1 from auth.users where email = r.email) then
      continue;
    end if;
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', r.email,
            extensions.crypt(r.sifre, extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
    insert into auth.identities (user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
    values (v_id, jsonb_build_object('sub', v_id::text, 'email', r.email, 'email_verified', true),
            'email', v_id::text, now(), now(), now());
  end loop;
end $$;
