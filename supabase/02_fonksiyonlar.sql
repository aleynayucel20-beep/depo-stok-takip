-- =====================================================================
-- Mobil Depo ve Stok Takip Sistemi — 02: İş kuralları (veritabanı fonksiyonları)
-- Seviye 0 süreçleri:
--   1.0 Kimlik doğrulama ve yetkilendirme  → oturum()
--   2.0 Ürün kartı yönetimi                → urun_kaydet()
--   3.0 Stok sorgulama                     → urun_ara()
--   4.0 Stok girişi ve çıkışı              → stok_islemi()
--   5.0 Transfer yönetimi (Seviye 1)       → transfer_gonder() [5.1, 5.2], transfer_teslim() [5.3, 5.4]
--   6.0 Sayım ve onaylı düzeltme           → sayim_gir(), sayim_karar()
--   7.0 İzleme                             → ana_ozet(), kritik_stoklar(), bekleyen_transferler(),
--                                            hareket_gecmisi(), sayim_listesi()
-- Uygulama tablolara doğrudan YAZAMAZ (03_guvenlik.sql); bütün değişiklikler bu
-- fonksiyonlardan geçer. Her fonksiyon kontrolleri ve kaydı tek işlemde (atomik) yapar.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Yardımcılar
-- ---------------------------------------------------------------------

-- Oturumdaki kullanıcı. Supabase Auth e-postası = <kart kodu>@depo.local
create or replace function public._ben() returns public.kullanici
language sql stable security definer set search_path = public as $$
  select k.* from public.kullanici k
  where lower(k.qr_kod) || '@depo.local' = lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function public._yetkili(p_k public.kullanici, p_depo int) returns boolean
language sql stable security definer set search_path = public as $$
  select p_k.kullanici_id is not null and p_k.aktif_mi and (
         p_k.rol = 'sorumlu'
      or exists (select 1 from public.kullanici_depo_yetki y
                 where y.kullanici_id = p_k.kullanici_id and y.depo_id = p_depo))
$$;

-- RLS politikalarında kullanılır
create or replace function public._yetkili_depo(p_depo int) returns boolean
language sql stable security definer set search_path = public as $$
  select public._yetkili(public._ben(), p_depo)
$$;

create or replace function public._sorumlu_mu() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select rol = 'sorumlu' and aktif_mi from public._ben()), false)
$$;

create or replace function public._sonuc(p_ok boolean, p_kod text, p_mesaj text, p_ek jsonb default '{}')
returns jsonb language sql immutable as $$
  select jsonb_build_object('ok', p_ok, 'kod', p_kod, 'mesaj', p_mesaj) || coalesce(p_ek, '{}'::jsonb)
$$;

-- 12.500 → "12,5"
create or replace function public._sayi(p numeric) returns text
language sql immutable as $$
  select replace(trim_scale(coalesce(p, 0))::text, '.', ',')
$$;

-- Türkçe bulunma eki: "Depo 1" → "Depo 1'de", "Depo 3" → "Depo 3'te"
create or replace function public._de(p_ad text) returns text
language plpgsql immutable as $$
declare
  s text := lower(trim(p_ad));
  son text := right(s, 1);
  unlu text;
  sert boolean;
begin
  if son ~ '[0-9]' then
    return p_ad || '''' || case son when '0' then 'da' when '1' then 'de' when '2' then 'de'
      when '3' then 'te' when '4' then 'te' when '5' then 'te' when '6' then 'da'
      when '7' then 'de' when '8' then 'de' else 'da' end;
  end if;
  unlu := right(regexp_replace(s, '[^aeıioöuü]', '', 'g'), 1);
  sert := son in ('f','s','t','k','ç','ş','h','p');
  return p_ad || '''' || case when sert then 't' else 'd' end
                      || case when unlu in ('a','ı','o','u') then 'a' else 'e' end;
end $$;

-- Arama için harf normalizasyonu (İ/ı/ş/ğ/ü/ö/ç)
create or replace function public._norm(p text) returns text
language sql immutable as $$
  select lower(translate(coalesce(p, ''), 'İIıŞşĞğÜüÖöÇç', 'iiissgguuoocc'))
$$;

-- 2.3 satır 7: geçersiz miktar
create or replace function public._miktar_hatasi(p_birim text, p_miktar numeric) returns text
language sql immutable as $$
  select case
    when p_miktar is null then 'Miktar boş bırakılamaz.'
    when p_miktar <= 0 then 'Miktar 0''dan büyük olmalıdır.'
    when p_birim = 'ADET' and p_miktar <> trunc(p_miktar) then 'Adet birimli üründe tam sayı giriniz.'
    when p_miktar <> round(p_miktar, 3) then 'En fazla 3 ondalık basamak girilebilir.'
    when p_miktar > 999999999 then 'Miktar çok büyük.'
    else null end
$$;

-- Stok satırını kilitler (yoksa 0 ile oluşturur) ve mevcut miktarı döndürür.
-- Kilit sayesinde aynı ürün–depo için eşzamanlı işlemler sırayla çalışır (2.3 satır 5).
create or replace function public._stok_kilitle(p_urun int, p_depo int) returns numeric
language plpgsql security definer set search_path = public as $$
declare v numeric;
begin
  insert into public.stok (urun_id, depo_id, miktar) values (p_urun, p_depo, 0)
  on conflict do nothing;
  select miktar into v from public.stok where urun_id = p_urun and depo_id = p_depo for update;
  return v;
end $$;

-- Çıkış için: satır yoksa oluşturmadan 0 kabul eder
create or replace function public._stok_kilitle_oku(p_urun int, p_depo int) returns numeric
language plpgsql security definer set search_path = public as $$
declare v numeric;
begin
  select miktar into v from public.stok where urun_id = p_urun and depo_id = p_depo for update;
  return coalesce(v, 0);
end $$;

create or replace function public._bekleyen_sayim_var(p_urun int, p_depo int) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.sayim
                 where urun_id = p_urun and depo_id = p_depo and onay_durumu = 'bekliyor')
$$;

create or replace function public._stok_miktari(p_urun int, p_depo int) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select miktar from public.stok where urun_id = p_urun and depo_id = p_depo), 0)
$$;

-- Aynı işlem numarası tekrar geldiğinde (çift gönderim / bağlantı kesildikten sonra yeniden sorgu)
create or replace function public._zaten(p_h public.stok_hareketi) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_u public.urun;
  v_depo int := coalesce(p_h.kaynak_depo_id, p_h.hedef_depo_id);
begin
  select * into v_u from public.urun where urun_id = p_h.urun_id;
  return public._sonuc(true, 'ZATEN_KAYITLI',
    'Bu işlem zaten kaydedildi; yeni kayıt oluşturulmadı.',
    jsonb_build_object('hareket_id', p_h.hareket_id, 'durum', p_h.durum,
                       'hareket_turu', p_h.hareket_turu,
                       'kalan', public._stok_miktari(p_h.urun_id, v_depo),
                       'birim', v_u.birim));
end $$;

-- ---------------------------------------------------------------------
-- 1.0 Kimlik doğrulama ve yetkilendirme
-- QR okutulunca uygulama Supabase Auth ile giriş yapar, ardından bunu çağırır.
-- ---------------------------------------------------------------------
create or replace function public.oturum() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_k public.kullanici;
begin
  v_k := public._ben();
  if v_k.kullanici_id is null then
    return public._sonuc(false, 'KART_TANIMSIZ', 'Kart tanınmadı. Bilgi işlem birimine başvurun.');
  end if;
  if not v_k.aktif_mi then
    return public._sonuc(false, 'PASIF', 'Hesabınız aktif değil.');
  end if;
  return public._sonuc(true, 'OK', 'Giriş başarılı.', jsonb_build_object(
    'kullanici', jsonb_build_object('kullanici_id', v_k.kullanici_id, 'ad_soyad', v_k.ad_soyad,
                                    'kullanici_adi', v_k.kullanici_adi, 'rol', v_k.rol),
    'yetkili_depolar', coalesce((select jsonb_agg(jsonb_build_object('depo_id', d.depo_id, 'depo_adi', d.depo_adi)
                                                  order by d.depo_adi)
                                 from public.depo d where public._yetkili(v_k, d.depo_id)), '[]'),
    'tum_depolar', coalesce((select jsonb_agg(jsonb_build_object('depo_id', d.depo_id, 'depo_adi', d.depo_adi)
                                              order by d.depo_adi)
                             from public.depo d), '[]')));
end $$;

-- ---------------------------------------------------------------------
-- 2.0 Ürün kartı yönetimi (yalnızca depo sorumlusu)
-- p_urun_id boşsa yeni kart; doluysa ad ve kritik seviye güncellenir
-- (kod ve birim, hareket geçmişi bozulmasın diye sonradan değiştirilemez).
-- ---------------------------------------------------------------------
create or replace function public.urun_kaydet(
  p_urun_id int, p_urun_kodu text, p_urun_adi text, p_birim text, p_kritik_seviye numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_k public.kullanici := public._ben();
  v_kod text := upper(regexp_replace(coalesce(p_urun_kodu, ''), '\s', '', 'g'));
  v_mevcut public.urun;
  v_id int;
begin
  if not coalesce(v_k.aktif_mi, false) or v_k.rol <> 'sorumlu' then
    return public._sonuc(false, 'YETKISIZ', 'Ürün kartını yalnızca depo sorumlusu tanımlayabilir.');
  end if;
  if coalesce(trim(p_urun_adi), '') = '' then
    return public._sonuc(false, 'GECERSIZ', 'Ürün adı boş bırakılamaz.');
  end if;
  if p_kritik_seviye is null or p_kritik_seviye < 0 then
    return public._sonuc(false, 'GECERSIZ', 'Kritik seviye 0 veya daha büyük olmalıdır.');
  end if;

  if p_urun_id is null then
    if v_kod = '' then
      return public._sonuc(false, 'GECERSIZ', 'Ürün kodu boş bırakılamaz.');
    end if;
    if p_birim not in ('ADET', 'KG', 'LT', 'M') then
      return public._sonuc(false, 'GECERSIZ', 'Birim ADET, KG, LT veya M olmalıdır.');
    end if;
    if p_birim = 'ADET' and p_kritik_seviye <> trunc(p_kritik_seviye) then
      return public._sonuc(false, 'GECERSIZ', 'Adet birimli üründe kritik seviye tam sayı olmalıdır.');
    end if;
    -- 2.3 satır 9: mükerrer ürün kartı
    select * into v_mevcut from public.urun
    where upper(regexp_replace(urun_kodu, '\s', '', 'g')) = v_kod;
    if found then
      return public._sonuc(false, 'MUKERRER_KOD',
        format('Bu ürün kodu zaten kayıtlı: %s – %s', v_mevcut.urun_kodu, v_mevcut.urun_adi));
    end if;
    begin
      insert into public.urun (urun_kodu, urun_adi, birim, kritik_seviye)
      values (v_kod, trim(p_urun_adi), p_birim, p_kritik_seviye)
      returning urun_id into v_id;
    exception when unique_violation then
      return public._sonuc(false, 'MUKERRER_KOD', format('Bu ürün kodu zaten kayıtlı: %s', v_kod));
    end;
    return public._sonuc(true, 'KAYDEDILDI', format('Ürün kartı oluşturuldu: %s – %s', v_kod, trim(p_urun_adi)),
                         jsonb_build_object('urun_id', v_id));
  end if;

  select * into v_mevcut from public.urun where urun_id = p_urun_id for update;
  if not found then
    return public._sonuc(false, 'BULUNAMADI', 'Ürün bulunamadı.');
  end if;
  if v_mevcut.birim = 'ADET' and p_kritik_seviye <> trunc(p_kritik_seviye) then
    return public._sonuc(false, 'GECERSIZ', 'Adet birimli üründe kritik seviye tam sayı olmalıdır.');
  end if;
  update public.urun set urun_adi = trim(p_urun_adi), kritik_seviye = p_kritik_seviye
  where urun_id = p_urun_id;
  return public._sonuc(true, 'KAYDEDILDI', 'Ürün kartı güncellendi.', jsonb_build_object('urun_id', p_urun_id));
end $$;

-- ---------------------------------------------------------------------
-- 4.0 Stok girişi ve çıkışı
-- Sıra (3.2 süreç akışı): işlem numarası → onay bekleyen sayım → kontroller
-- (yetki, miktar, kayıt anındaki stok) → stoğu güncelle ve hareketi tek adımda kaydet.
-- ---------------------------------------------------------------------
create or replace function public.stok_islemi(
  p_islem_no text, p_tur text, p_urun_id int, p_depo_id int, p_miktar numeric,
  p_aciklama text default null, p_gorulen_miktar numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_k public.kullanici := public._ben();
  v_u public.urun;
  v_d public.depo;
  v_h public.stok_hareketi;
  v_hata text;
  v_stok numeric;
  v_yeni numeric;
begin
  if not coalesce(v_k.aktif_mi, false) then
    return public._sonuc(false, 'YETKISIZ', 'Oturum geçersiz veya hesabınız aktif değil.');
  end if;
  if v_k.rol <> 'personel' then
    return public._sonuc(false, 'YETKISIZ', 'Stok giriş ve çıkışını depo personeli yapar.');
  end if;
  if p_tur not in ('giriş', 'çıkış') then
    return public._sonuc(false, 'GECERSIZ', 'İşlem türü giriş veya çıkış olmalıdır.');
  end if;
  if coalesce(trim(p_islem_no), '') = '' then
    return public._sonuc(false, 'GECERSIZ', 'İşlem numarası eksik.');
  end if;

  -- 1) Bu işlem numarası daha önce kaydedildi mi? (2.3 satır 2 ve 4)
  select * into v_h from public.stok_hareketi where islem_no = p_islem_no;
  if found then return public._zaten(v_h); end if;

  select * into v_u from public.urun where urun_id = p_urun_id;
  if not found then return public._sonuc(false, 'BULUNAMADI', 'Ürün bulunamadı.'); end if;
  select * into v_d from public.depo where depo_id = p_depo_id;
  if not found then return public._sonuc(false, 'BULUNAMADI', 'Depo bulunamadı.'); end if;

  -- Kontroller: yetki ve miktar
  if not public._yetkili(v_k, p_depo_id) then
    return public._sonuc(false, 'YETKISIZ_DEPO', format('%s için işlem yetkiniz yok.', v_d.depo_adi));
  end if;
  v_hata := public._miktar_hatasi(v_u.birim, p_miktar);
  if v_hata is not null then return public._sonuc(false, 'GECERSIZ_MIKTAR', v_hata); end if;

  -- Stok satırını kilitle: bu andan sonra aynı ürün–depoya başka işlem bekler
  if p_tur = 'giriş' then
    v_stok := public._stok_kilitle(p_urun_id, p_depo_id);
  else
    v_stok := public._stok_kilitle_oku(p_urun_id, p_depo_id);
  end if;

  -- 2) Ürün için onay bekleyen sayım var mı? (2.3 satır 10) → işlem bekletilir
  if public._bekleyen_sayim_var(p_urun_id, p_depo_id) then
    insert into public.stok_hareketi (islem_no, hareket_turu, urun_id, kaynak_depo_id, hedef_depo_id,
                                      miktar, durum, aciklama, kullanici_id)
    values (p_islem_no, p_tur, p_urun_id,
            case when p_tur = 'çıkış' then p_depo_id end,
            case when p_tur = 'giriş' then p_depo_id end,
            p_miktar, 'bekliyor', nullif(trim(p_aciklama), ''), v_k.kullanici_id)
    returning * into v_h;
    return public._sonuc(true, 'BEKLETILDI',
      format('%s bu ürün için onay bekleyen sayım var. İşlem bekletildi; depo sorumlusu sayımı onaylayınca güncel stoğa göre yeniden kontrol edilecek.',
             public._de(v_d.depo_adi)),
      jsonb_build_object('hareket_id', v_h.hareket_id, 'durum', 'bekliyor'));
  end if;

  -- 3) Kayıt anındaki stok yeterli mi? (2.3 satır 1 ve 5)
  if p_tur = 'çıkış' and v_stok < p_miktar then
    if p_gorulen_miktar is not null and p_gorulen_miktar <> v_stok then
      return public._sonuc(false, 'STOK_DEGISTI',
        format('Stok siz işlem yaparken değişti, güncel stok: %s %s. %s %s çıkış yapılamaz.',
               public._sayi(v_stok), lower(v_u.birim), public._sayi(p_miktar), lower(v_u.birim)),
        jsonb_build_object('guncel', v_stok));
    end if;
    return public._sonuc(false, 'YETERSIZ_STOK',
      format('%s %s %s var, %s %s çıkış yapılamaz.', public._de(v_d.depo_adi),
             public._sayi(v_stok), lower(v_u.birim), public._sayi(p_miktar), lower(v_u.birim)),
      jsonb_build_object('guncel', v_stok));
  end if;

  -- 4) Stoğu güncelle ve hareketi aynı işlemde kaydet
  update public.stok
     set miktar = miktar + case when p_tur = 'giriş' then p_miktar else -p_miktar end
   where urun_id = p_urun_id and depo_id = p_depo_id
  returning miktar into v_yeni;

  insert into public.stok_hareketi (islem_no, hareket_turu, urun_id, kaynak_depo_id, hedef_depo_id,
                                    miktar, durum, aciklama, kullanici_id)
  values (p_islem_no, p_tur, p_urun_id,
          case when p_tur = 'çıkış' then p_depo_id end,
          case when p_tur = 'giriş' then p_depo_id end,
          p_miktar, 'tamamlandı', nullif(trim(p_aciklama), ''), v_k.kullanici_id)
  returning * into v_h;

  return public._sonuc(true, 'KAYDEDILDI', 'Kaydedildi.', jsonb_build_object(
    'hareket_id', v_h.hareket_id, 'durum', 'tamamlandı', 'kalan', v_yeni, 'birim', v_u.birim,
    'depo_adi', v_d.depo_adi,
    'kritik', (v_u.kritik_seviye > 0 and v_yeni <= v_u.kritik_seviye),
    'kritik_seviye', v_u.kritik_seviye));

exception when unique_violation then
  -- Aynı işlem numarası eşzamanlı ikinci kez geldi: yeni kayıt oluşmaz
  select * into v_h from public.stok_hareketi where islem_no = p_islem_no;
  if found then return public._zaten(v_h); end if;
  raise;
end $$;

-- ---------------------------------------------------------------------
-- 5.0 Transfer — 5.1 doğrula, 5.2 kaynak stoğu düş ve "yolda" kaydet
-- ---------------------------------------------------------------------
create or replace function public.transfer_gonder(
  p_islem_no text, p_urun_id int, p_kaynak_depo_id int, p_hedef_depo_id int, p_miktar numeric,
  p_aciklama text default null, p_gorulen_miktar numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_k public.kullanici := public._ben();
  v_u public.urun;
  v_kd public.depo;
  v_hd public.depo;
  v_h public.stok_hareketi;
  v_hata text;
  v_stok numeric;
  v_yeni numeric;
begin
  if not coalesce(v_k.aktif_mi, false) then
    return public._sonuc(false, 'YETKISIZ', 'Oturum geçersiz veya hesabınız aktif değil.');
  end if;
  if v_k.rol <> 'personel' then
    return public._sonuc(false, 'YETKISIZ', 'Transferi depo personeli yapar.');
  end if;
  if coalesce(trim(p_islem_no), '') = '' then
    return public._sonuc(false, 'GECERSIZ', 'İşlem numarası eksik.');
  end if;

  select * into v_h from public.stok_hareketi where islem_no = p_islem_no;
  if found then return public._zaten(v_h); end if;

  select * into v_u from public.urun where urun_id = p_urun_id;
  if not found then return public._sonuc(false, 'BULUNAMADI', 'Ürün bulunamadı.'); end if;
  select * into v_kd from public.depo where depo_id = p_kaynak_depo_id;
  select * into v_hd from public.depo where depo_id = p_hedef_depo_id;
  if v_kd.depo_id is null or v_hd.depo_id is null then
    return public._sonuc(false, 'BULUNAMADI', 'Kaynak veya hedef depo bulunamadı.');
  end if;
  if p_kaynak_depo_id = p_hedef_depo_id then
    return public._sonuc(false, 'GECERSIZ', 'Kaynak ve hedef depo aynı olamaz.');
  end if;
  if not public._yetkili(v_k, p_kaynak_depo_id) then
    return public._sonuc(false, 'YETKISIZ_DEPO', format('%s için işlem yetkiniz yok.', v_kd.depo_adi));
  end if;
  v_hata := public._miktar_hatasi(v_u.birim, p_miktar);
  if v_hata is not null then return public._sonuc(false, 'GECERSIZ_MIKTAR', v_hata); end if;

  v_stok := public._stok_kilitle_oku(p_urun_id, p_kaynak_depo_id);

  if public._bekleyen_sayim_var(p_urun_id, p_kaynak_depo_id) then
    insert into public.stok_hareketi (islem_no, hareket_turu, urun_id, kaynak_depo_id, hedef_depo_id,
                                      miktar, durum, aciklama, kullanici_id)
    values (p_islem_no, 'transfer', p_urun_id, p_kaynak_depo_id, p_hedef_depo_id,
            p_miktar, 'bekliyor', nullif(trim(p_aciklama), ''), v_k.kullanici_id)
    returning * into v_h;
    return public._sonuc(true, 'BEKLETILDI',
      format('%s bu ürün için onay bekleyen sayım var. Transfer bekletildi; depo sorumlusu sayımı onaylayınca güncel stoğa göre yeniden kontrol edilecek.',
             public._de(v_kd.depo_adi)),
      jsonb_build_object('hareket_id', v_h.hareket_id, 'durum', 'bekliyor'));
  end if;

  if v_stok < p_miktar then
    if p_gorulen_miktar is not null and p_gorulen_miktar <> v_stok then
      return public._sonuc(false, 'STOK_DEGISTI',
        format('Stok siz işlem yaparken değişti, güncel stok: %s %s. %s %s transfer edilemez.',
               public._sayi(v_stok), lower(v_u.birim), public._sayi(p_miktar), lower(v_u.birim)),
        jsonb_build_object('guncel', v_stok));
    end if;
    return public._sonuc(false, 'YETERSIZ_STOK',
      format('%s %s %s var, %s %s transfer edilemez.', public._de(v_kd.depo_adi),
             public._sayi(v_stok), lower(v_u.birim), public._sayi(p_miktar), lower(v_u.birim)),
      jsonb_build_object('guncel', v_stok));
  end if;

  update public.stok set miktar = miktar - p_miktar
   where urun_id = p_urun_id and depo_id = p_kaynak_depo_id
  returning miktar into v_yeni;

  insert into public.stok_hareketi (islem_no, hareket_turu, urun_id, kaynak_depo_id, hedef_depo_id,
                                    miktar, durum, aciklama, kullanici_id)
  values (p_islem_no, 'transfer', p_urun_id, p_kaynak_depo_id, p_hedef_depo_id,
          p_miktar, 'yolda', nullif(trim(p_aciklama), ''), v_k.kullanici_id)
  returning * into v_h;

  return public._sonuc(true, 'YOLDA',
    format('%s %s yolda; %s teslim alana kadar hiçbir depoda kullanılamaz.',
           public._sayi(p_miktar), lower(v_u.birim), v_hd.depo_adi),
    jsonb_build_object('hareket_id', v_h.hareket_id, 'durum', 'yolda', 'kalan', v_yeni,
                       'birim', v_u.birim, 'depo_adi', v_kd.depo_adi,
                       'kritik', (v_u.kritik_seviye > 0 and v_yeni <= v_u.kritik_seviye),
                       'kritik_seviye', v_u.kritik_seviye));
exception when unique_violation then
  select * into v_h from public.stok_hareketi where islem_no = p_islem_no;
  if found then return public._zaten(v_h); end if;
  raise;
end $$;

-- ---------------------------------------------------------------------
-- 5.3 Teslim kararını al, 5.4 hedef stoğu artır veya kaynağa iade et
-- ---------------------------------------------------------------------
create or replace function public.transfer_teslim(p_hareket_id bigint, p_kabul boolean, p_gerekce text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_k public.kullanici := public._ben();
  v_h public.stok_hareketi;
  v_u public.urun;
  v_kd public.depo;
  v_hd public.depo;
  v_yeni numeric;
begin
  if not coalesce(v_k.aktif_mi, false) or v_k.rol <> 'personel' then
    return public._sonuc(false, 'YETKISIZ', 'Teslim kararını hedef depo personeli verir.');
  end if;

  select * into v_h from public.stok_hareketi where hareket_id = p_hareket_id for update;
  if not found or v_h.hareket_turu <> 'transfer' then
    return public._sonuc(false, 'BULUNAMADI', 'Transfer bulunamadı.');
  end if;
  if not public._yetkili(v_k, v_h.hedef_depo_id) then
    return public._sonuc(false, 'YETKISIZ_DEPO', 'Bu transferi yalnızca hedef depo personeli teslim alabilir.');
  end if;
  if v_h.durum <> 'yolda' then
    return public._sonuc(false, 'SONUCLANMIS', format('Bu transfer zaten sonuçlandırılmış (durum: %s).', v_h.durum));
  end if;

  select * into v_u from public.urun where urun_id = v_h.urun_id;
  select * into v_kd from public.depo where depo_id = v_h.kaynak_depo_id;
  select * into v_hd from public.depo where depo_id = v_h.hedef_depo_id;

  if p_kabul then
    v_yeni := public._stok_kilitle(v_h.urun_id, v_h.hedef_depo_id);
    if public._bekleyen_sayim_var(v_h.urun_id, v_h.hedef_depo_id) then
      return public._sonuc(false, 'SAYIM_BEKLIYOR',
        format('%s bu ürün için onay bekleyen sayım var; teslim, sayım onaylandıktan sonra alınabilir.',
               public._de(v_hd.depo_adi)));
    end if;
    update public.stok set miktar = miktar + v_h.miktar
     where urun_id = v_h.urun_id and depo_id = v_h.hedef_depo_id
    returning miktar into v_yeni;
    update public.stok_hareketi set durum = 'tamamlandı' where hareket_id = v_h.hareket_id;
    return public._sonuc(true, 'TESLIM_ALINDI',
      format('Teslim alındı. %s stoğu: %s %s.', v_hd.depo_adi, public._sayi(v_yeni), lower(v_u.birim)),
      jsonb_build_object('kalan', v_yeni, 'birim', v_u.birim));
  end if;

  if length(trim(coalesce(p_gerekce, ''))) < 3 then
    return public._sonuc(false, 'GEREKCE_GEREKLI', 'Ret gerekçesi yazınız.');
  end if;
  v_yeni := public._stok_kilitle(v_h.urun_id, v_h.kaynak_depo_id);
  if public._bekleyen_sayim_var(v_h.urun_id, v_h.kaynak_depo_id) then
    return public._sonuc(false, 'SAYIM_BEKLIYOR',
      format('%s bu ürün için onay bekleyen sayım var; iade, sayım onaylandıktan sonra yapılabilir.',
             public._de(v_kd.depo_adi)));
  end if;
  update public.stok set miktar = miktar + v_h.miktar
   where urun_id = v_h.urun_id and depo_id = v_h.kaynak_depo_id
  returning miktar into v_yeni;
  update public.stok_hareketi set durum = 'reddedildi', ret_gerekcesi = trim(p_gerekce)
   where hareket_id = v_h.hareket_id;
  return public._sonuc(true, 'IADE_EDILDI',
    format('Transfer reddedildi; %s %s kaynak depoya (%s) iade edildi. Ret gerekçesi kaydedildi.',
           public._sayi(v_h.miktar), lower(v_u.birim), v_kd.depo_adi));
end $$;

-- ---------------------------------------------------------------------
-- 6.0 Sayım ve onaylı düzeltme
-- Sayımı yalnızca depo personeli girer; fark varsa stok değişmez, sorumlu onayına gider.
-- ---------------------------------------------------------------------
create or replace function public.sayim_gir(p_urun_id int, p_depo_id int, p_sayilan_miktar numeric, p_aciklama text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_k public.kullanici := public._ben();
  v_u public.urun;
  v_d public.depo;
  v_stok numeric;
  v_s public.sayim;
begin
  if not coalesce(v_k.aktif_mi, false) or v_k.rol <> 'personel' then
    return public._sonuc(false, 'YETKISIZ', 'Sayımı depo personeli girer.');
  end if;
  select * into v_u from public.urun where urun_id = p_urun_id;
  if not found then return public._sonuc(false, 'BULUNAMADI', 'Ürün bulunamadı.'); end if;
  select * into v_d from public.depo where depo_id = p_depo_id;
  if not found then return public._sonuc(false, 'BULUNAMADI', 'Depo bulunamadı.'); end if;
  if not public._yetkili(v_k, p_depo_id) then
    return public._sonuc(false, 'YETKISIZ_DEPO', format('%s için işlem yetkiniz yok.', v_d.depo_adi));
  end if;
  if p_sayilan_miktar is null or p_sayilan_miktar < 0 then
    return public._sonuc(false, 'GECERSIZ_MIKTAR', 'Sayılan miktar 0 veya daha büyük olmalıdır.');
  end if;
  if v_u.birim = 'ADET' and p_sayilan_miktar <> trunc(p_sayilan_miktar) then
    return public._sonuc(false, 'GECERSIZ_MIKTAR', 'Adet birimli üründe tam sayı giriniz.');
  end if;
  if coalesce(trim(p_aciklama), '') = '' then
    return public._sonuc(false, 'ACIKLAMA_GEREKLI', 'Sayım için açıklama giriniz (ör. fark nedeni).');
  end if;

  v_stok := public._stok_kilitle(p_urun_id, p_depo_id);
  if public._bekleyen_sayim_var(p_urun_id, p_depo_id) then
    return public._sonuc(false, 'SAYIM_ZATEN_BEKLIYOR',
      'Bu ürün ve depo için zaten onay bekleyen bir sayım var.');
  end if;

  insert into public.sayim (urun_id, depo_id, sistem_miktari, sayilan_miktar, aciklama, onay_durumu, sayan_id)
  values (p_urun_id, p_depo_id, v_stok, p_sayilan_miktar, trim(p_aciklama),
          case when p_sayilan_miktar = v_stok then 'onaylandı' else 'bekliyor' end,
          v_k.kullanici_id)
  returning * into v_s;

  if v_s.fark = 0 then
    return public._sonuc(true, 'FARK_YOK',
      'Fark yok; stok değişmedi, sayım kaydı saklandı.',
      jsonb_build_object('sayim_id', v_s.sayim_id, 'fark', 0));
  end if;
  return public._sonuc(true, 'ONAY_BEKLIYOR',
    format('Fark: %s%s %s. Depo sorumlusunun onayına gönderildi; onaylanana kadar stok değişmez.',
           case when v_s.fark > 0 then '+' else '' end, public._sayi(v_s.fark), lower(v_u.birim)),
    jsonb_build_object('sayim_id', v_s.sayim_id, 'fark', v_s.fark));
exception when unique_violation then
  return public._sonuc(false, 'SAYIM_ZATEN_BEKLIYOR', 'Bu ürün ve depo için zaten onay bekleyen bir sayım var.');
end $$;

-- Onay beklerken bekletilen işlemleri güncel stoğa göre yeniden değerlendirir (2.3 satır 10)
create or replace function public._bekleyenleri_isle(p_urun int, p_depo int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r public.stok_hareketi;
  v_k public.kullanici;
  v_u public.urun;
  v_stok numeric;
  v_tamam int := 0;
  v_red int := 0;
begin
  select * into v_u from public.urun where urun_id = p_urun;
  for r in
    select * from public.stok_hareketi
     where durum = 'bekliyor' and urun_id = p_urun
       and ((hareket_turu = 'giriş' and hedef_depo_id = p_depo)
         or (hareket_turu in ('çıkış', 'transfer') and kaynak_depo_id = p_depo))
     order by hareket_id
     for update
  loop
    select * into v_k from public.kullanici where kullanici_id = r.kullanici_id;
    v_stok := public._stok_kilitle(p_urun, p_depo);
    if not public._yetkili(v_k, p_depo) then
      update public.stok_hareketi set durum = 'reddedildi',
             ret_gerekcesi = 'Sayım onayından sonra yapılan kontrolde kullanıcının depo yetkisi yok.'
       where hareket_id = r.hareket_id;
      v_red := v_red + 1;
    elsif r.hareket_turu = 'giriş' then
      update public.stok set miktar = miktar + r.miktar where urun_id = p_urun and depo_id = p_depo;
      update public.stok_hareketi set durum = 'tamamlandı' where hareket_id = r.hareket_id;
      v_tamam := v_tamam + 1;
    elsif v_stok >= r.miktar then
      update public.stok set miktar = miktar - r.miktar where urun_id = p_urun and depo_id = p_depo;
      update public.stok_hareketi
         set durum = case when r.hareket_turu = 'transfer' then 'yolda' else 'tamamlandı' end
       where hareket_id = r.hareket_id;
      v_tamam := v_tamam + 1;
    else
      update public.stok_hareketi set durum = 'reddedildi',
             ret_gerekcesi = format('Sayım onayından sonra stok yetersiz (mevcut: %s %s).',
                                    public._sayi(v_stok), lower(v_u.birim))
       where hareket_id = r.hareket_id;
      v_red := v_red + 1;
    end if;
  end loop;
  return jsonb_build_object('yeniden_degerlendirilen', v_tamam + v_red,
                            'tamamlanan', v_tamam, 'reddedilen', v_red);
end $$;

create or replace function public.sayim_karar(p_sayim_id bigint, p_onay boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_k public.kullanici := public._ben();
  v_s public.sayim;
  v_u public.urun;
  v_bek jsonb;
  v_mesaj text;
begin
  if not coalesce(v_k.aktif_mi, false) or v_k.rol <> 'sorumlu' then
    return public._sonuc(false, 'YETKISIZ', 'Sayım farkını yalnızca depo sorumlusu onaylayabilir.');
  end if;
  select * into v_s from public.sayim where sayim_id = p_sayim_id for update;
  if not found then return public._sonuc(false, 'BULUNAMADI', 'Sayım bulunamadı.'); end if;
  if v_s.onay_durumu <> 'bekliyor' then
    return public._sonuc(false, 'SONUCLANMIS', format('Bu sayım zaten sonuçlandırılmış (%s).', v_s.onay_durumu));
  end if;
  select * into v_u from public.urun where urun_id = v_s.urun_id;

  perform public._stok_kilitle(v_s.urun_id, v_s.depo_id);

  if p_onay then
    -- Düzeltme kaydı oluşur, stok sayılan miktara güncellenir (hatalı hareket silinmez)
    insert into public.stok_hareketi (islem_no, hareket_turu, urun_id, kaynak_depo_id, hedef_depo_id,
                                      miktar, durum, aciklama, kullanici_id)
    values ('SAYIM-' || v_s.sayim_id, 'düzeltme', v_s.urun_id,
            case when v_s.fark < 0 then v_s.depo_id end,
            case when v_s.fark > 0 then v_s.depo_id end,
            abs(v_s.fark), 'tamamlandı',
            format('Sayım düzeltmesi (sayım no %s): %s', v_s.sayim_id, v_s.aciklama),
            v_k.kullanici_id);
    update public.stok set miktar = v_s.sayilan_miktar
     where urun_id = v_s.urun_id and depo_id = v_s.depo_id;
    update public.sayim set onay_durumu = 'onaylandı', onaylayan_id = v_k.kullanici_id
     where sayim_id = v_s.sayim_id;
    v_mesaj := format('Sayım onaylandı; düzeltme kaydı oluştu, stok %s %s olarak güncellendi.',
                      public._sayi(v_s.sayilan_miktar), lower(v_u.birim));
  else
    update public.sayim set onay_durumu = 'reddedildi', onaylayan_id = v_k.kullanici_id
     where sayim_id = v_s.sayim_id;
    v_mesaj := 'Sayım reddedildi; stok değişmedi, sayım kaydı saklandı.';
  end if;

  v_bek := public._bekleyenleri_isle(v_s.urun_id, v_s.depo_id);
  if (v_bek ->> 'yeniden_degerlendirilen')::int > 0 then
    v_mesaj := v_mesaj || format(' Bekletilen %s işlem yeniden kontrol edildi: %s tamamlandı, %s reddedildi.',
      v_bek ->> 'yeniden_degerlendirilen', v_bek ->> 'tamamlanan', v_bek ->> 'reddedilen');
  end if;
  return public._sonuc(true, case when p_onay then 'ONAYLANDI' else 'REDDEDILDI' end, v_mesaj, v_bek);
end $$;

-- ---------------------------------------------------------------------
-- 3.0 Stok sorgulama — ürün kodu veya adıyla arama; yalnızca yetkili depolar
-- ---------------------------------------------------------------------
create or replace function public.urun_ara(p_metin text default '')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_k public.kullanici := public._ben();
  v_ara text := public._norm(trim(coalesce(p_metin, '')));
begin
  if not coalesce(v_k.aktif_mi, false) then
    return public._sonuc(false, 'YETKISIZ', 'Oturum geçersiz.');
  end if;
  return public._sonuc(true, 'OK', '', jsonb_build_object('urunler', coalesce((
    select jsonb_agg(x order by x ->> 'urun_kodu')
    from (
      select jsonb_build_object(
        'urun_id', u.urun_id, 'urun_kodu', u.urun_kodu, 'urun_adi', u.urun_adi,
        'birim', u.birim, 'kritik_seviye', u.kritik_seviye,
        'yolda', coalesce((select sum(h.miktar) from public.stok_hareketi h
                           where h.urun_id = u.urun_id and h.durum = 'yolda'
                             and (public._yetkili(v_k, h.kaynak_depo_id) or public._yetkili(v_k, h.hedef_depo_id))), 0),
        'stoklar', coalesce((
          select jsonb_agg(jsonb_build_object(
                   'depo_id', d.depo_id, 'depo_adi', d.depo_adi,
                   'miktar', coalesce(s.miktar, 0),
                   'kritik', s.urun_id is not null and u.kritik_seviye > 0 and s.miktar <= u.kritik_seviye,
                   'bekleyen_sayim', public._bekleyen_sayim_var(u.urun_id, d.depo_id))
                 order by d.depo_adi)
          from public.depo d
          left join public.stok s on s.urun_id = u.urun_id and s.depo_id = d.depo_id
          where public._yetkili(v_k, d.depo_id)), '[]')) as x
      from public.urun u
      where v_ara = ''
         or public._norm(u.urun_kodu) like '%' || replace(v_ara, ' ', '') || '%'
         or public._norm(u.urun_adi) like '%' || v_ara || '%'
      order by u.urun_kodu
      limit case when v_ara = '' then 300 else 50 end
    ) t), '[]')));
end $$;

-- ---------------------------------------------------------------------
-- 7.0 İzleme
-- ---------------------------------------------------------------------
create or replace function public.kritik_stoklar()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_k public.kullanici := public._ben();
begin
  if not coalesce(v_k.aktif_mi, false) then return public._sonuc(false, 'YETKISIZ', 'Oturum geçersiz.'); end if;
  return public._sonuc(true, 'OK', '', jsonb_build_object('liste', coalesce((
    select jsonb_agg(jsonb_build_object(
             'urun_id', u.urun_id, 'urun_kodu', u.urun_kodu, 'urun_adi', u.urun_adi, 'birim', u.birim,
             'depo_id', d.depo_id, 'depo_adi', d.depo_adi, 'miktar', s.miktar,
             'kritik_seviye', u.kritik_seviye)
           order by s.miktar / nullif(u.kritik_seviye, 0), u.urun_kodu)
    from public.stok s
    join public.urun u on u.urun_id = s.urun_id
    join public.depo d on d.depo_id = s.depo_id
    where u.kritik_seviye > 0 and s.miktar <= u.kritik_seviye
      and public._yetkili(v_k, s.depo_id)), '[]')));
end $$;

create or replace function public._hareket_json(h public.stok_hareketi, p_k public.kullanici)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'hareket_id', h.hareket_id, 'islem_no', h.islem_no, 'hareket_turu', h.hareket_turu,
    'urun_id', h.urun_id, 'urun_kodu', u.urun_kodu, 'urun_adi', u.urun_adi, 'birim', u.birim,
    'kaynak_depo_id', h.kaynak_depo_id, 'kaynak_depo', kd.depo_adi,
    'hedef_depo_id', h.hedef_depo_id, 'hedef_depo', hd.depo_adi,
    'miktar', h.miktar, 'durum', h.durum, 'aciklama', h.aciklama, 'ret_gerekcesi', h.ret_gerekcesi,
    'kullanici', k.ad_soyad, 'islem_tarihi', h.islem_tarihi,
    'teslim_alabilir', h.hareket_turu = 'transfer' and h.durum = 'yolda' and p_k.rol = 'personel'
                       and public._yetkili(p_k, h.hedef_depo_id))
  from public.urun u, public.kullanici k
  left join public.depo kd on kd.depo_id = h.kaynak_depo_id
  left join public.depo hd on hd.depo_id = h.hedef_depo_id
  where u.urun_id = h.urun_id and k.kullanici_id = h.kullanici_id
$$;

create or replace function public.bekleyen_transferler()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_k public.kullanici := public._ben();
begin
  if not coalesce(v_k.aktif_mi, false) then return public._sonuc(false, 'YETKISIZ', 'Oturum geçersiz.'); end if;
  return public._sonuc(true, 'OK', '', jsonb_build_object('liste', coalesce((
    select jsonb_agg(public._hareket_json(h, v_k) order by h.islem_tarihi)
    from public.stok_hareketi h
    where h.hareket_turu = 'transfer' and h.durum = 'yolda'
      and (public._yetkili(v_k, h.kaynak_depo_id) or public._yetkili(v_k, h.hedef_depo_id))), '[]')));
end $$;

create or replace function public.hareket_gecmisi(p_metin text default '', p_limit int default 100)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_k public.kullanici := public._ben();
  v_ara text := public._norm(trim(coalesce(p_metin, '')));
begin
  if not coalesce(v_k.aktif_mi, false) then return public._sonuc(false, 'YETKISIZ', 'Oturum geçersiz.'); end if;
  return public._sonuc(true, 'OK', '', jsonb_build_object('liste', coalesce((
    select jsonb_agg(j order by (j ->> 'hareket_id')::bigint desc)
    from (
      select public._hareket_json(h, v_k) as j
      from public.stok_hareketi h
      join public.urun u on u.urun_id = h.urun_id
      where (public._yetkili(v_k, h.kaynak_depo_id) or public._yetkili(v_k, h.hedef_depo_id))
        and (v_ara = '' or public._norm(u.urun_kodu) like '%' || v_ara || '%'
                        or public._norm(u.urun_adi) like '%' || v_ara || '%')
      order by h.hareket_id desc
      limit least(greatest(coalesce(p_limit, 100), 1), 500)
    ) t), '[]')));
end $$;

create or replace function public.sayim_listesi()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_k public.kullanici := public._ben();
begin
  if not coalesce(v_k.aktif_mi, false) then return public._sonuc(false, 'YETKISIZ', 'Oturum geçersiz.'); end if;
  return public._sonuc(true, 'OK', '', jsonb_build_object('liste', coalesce((
    select jsonb_agg(j order by (j ->> 'onay_durumu') <> 'bekliyor', (j ->> 'sayim_id')::bigint desc)
    from (
      select jsonb_build_object(
        'sayim_id', s.sayim_id, 'urun_id', s.urun_id, 'urun_kodu', u.urun_kodu, 'urun_adi', u.urun_adi,
        'birim', u.birim, 'depo_id', s.depo_id, 'depo_adi', d.depo_adi,
        'sistem_miktari', s.sistem_miktari, 'sayilan_miktar', s.sayilan_miktar, 'fark', s.fark,
        'aciklama', s.aciklama, 'onay_durumu', s.onay_durumu,
        'sayan', ks.ad_soyad, 'onaylayan', ko.ad_soyad, 'sayim_tarihi', s.sayim_tarihi,
        'bekletilen_islem', (select count(*) from public.stok_hareketi h
                             where h.durum = 'bekliyor' and h.urun_id = s.urun_id
                               and (h.kaynak_depo_id = s.depo_id or h.hedef_depo_id = s.depo_id))) as j
      from public.sayim s
      join public.urun u on u.urun_id = s.urun_id
      join public.depo d on d.depo_id = s.depo_id
      join public.kullanici ks on ks.kullanici_id = s.sayan_id
      left join public.kullanici ko on ko.kullanici_id = s.onaylayan_id
      where public._yetkili(v_k, s.depo_id)
      order by (s.onay_durumu <> 'bekliyor'), s.sayim_id desc
      limit 100
    ) t), '[]')));
end $$;

-- Ana ekrandaki sayaçlar
create or replace function public.ana_ozet()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_k public.kullanici := public._ben();
begin
  if not coalesce(v_k.aktif_mi, false) then return public._sonuc(false, 'YETKISIZ', 'Oturum geçersiz.'); end if;
  return public._sonuc(true, 'OK', '', jsonb_build_object(
    'gelen_transfer', (select count(*) from public.stok_hareketi h
                       where h.hareket_turu = 'transfer' and h.durum = 'yolda'
                         and v_k.rol = 'personel' and public._yetkili(v_k, h.hedef_depo_id)),
    'yoldaki_transfer', (select count(*) from public.stok_hareketi h
                         where h.hareket_turu = 'transfer' and h.durum = 'yolda'
                           and (public._yetkili(v_k, h.kaynak_depo_id) or public._yetkili(v_k, h.hedef_depo_id))),
    'bekleyen_sayim', (select count(*) from public.sayim s
                       where s.onay_durumu = 'bekliyor' and public._yetkili(v_k, s.depo_id)),
    'bekletilen_islem', (select count(*) from public.stok_hareketi h
                         where h.durum = 'bekliyor'
                           and (public._yetkili(v_k, h.kaynak_depo_id) or public._yetkili(v_k, h.hedef_depo_id))),
    'kritik', (select count(*) from public.stok s join public.urun u on u.urun_id = s.urun_id
               where u.kritik_seviye > 0 and s.miktar <= u.kritik_seviye
                 and public._yetkili(v_k, s.depo_id))));
end $$;
