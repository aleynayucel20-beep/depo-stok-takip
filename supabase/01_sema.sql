-- =====================================================================
-- Mobil Depo ve Stok Takip Sistemi — 01: Veritabanı şeması
-- Rapor 3.4 (Basit veri modeli) ile birebir aynıdır.
--   D1 = kullanici, depo, kullanici_depo_yetki
--   D2 = urun   D3 = stok   D4 = stok_hareketi   D5 = sayim
-- Supabase > SQL Editor'de sırasıyla 01, 02, 03, 04 dosyalarını çalıştırın.
-- =====================================================================

-- ---------- D1: Kullanıcılar ve depo yetkileri ----------
create table public.depo (
  depo_id    int generated always as identity primary key,
  depo_adi   text not null unique
);

create table public.kullanici (
  kullanici_id   int generated always as identity primary key,
  ad_soyad       text not null,
  kullanici_adi  text not null unique,
  qr_kod         text not null unique,           -- kimlik kartındaki kart kodu (ör. PRS-001)
  rol            text not null check (rol in ('personel', 'sorumlu')),
  aktif_mi       boolean not null default true
);

create table public.kullanici_depo_yetki (
  kullanici_id  int not null references public.kullanici(kullanici_id),
  depo_id       int not null references public.depo(depo_id),
  primary key (kullanici_id, depo_id)
);

-- ---------- D2: Ürünler ----------
create table public.urun (
  urun_id        int generated always as identity primary key,
  urun_kodu      text not null unique,            -- büyük harf, boşluksuz saklanır
  urun_adi       text not null,
  birim          text not null check (birim in ('ADET', 'KG', 'LT', 'M')),
  kritik_seviye  numeric(12,3) not null default 0 check (kritik_seviye >= 0)
);
-- 2.3 satır 9: büyük/küçük harf ve boşluk farkı aynı kod sayılır
create unique index urun_kodu_normal_tekil
  on public.urun (upper(regexp_replace(urun_kodu, '\s', '', 'g')));

-- ---------- D3: Stok (ürün–depo çifti başına miktar) ----------
create table public.stok (
  urun_id  int not null references public.urun(urun_id),
  depo_id  int not null references public.depo(depo_id),
  miktar   numeric(12,3) not null default 0 check (miktar >= 0),   -- negatif stok olamaz (2.3 satır 1, 5)
  primary key (urun_id, depo_id)
);

-- ---------- D4: Stok hareketleri ve transfer kayıtları ----------
create table public.stok_hareketi (
  hareket_id      bigint generated always as identity primary key,
  islem_no        text not null unique,            -- mükerrer kayıt engeli (2.3 satır 2, 4)
  hareket_turu    text not null check (hareket_turu in ('giriş', 'çıkış', 'transfer', 'düzeltme')),
  urun_id         int not null references public.urun(urun_id),
  kaynak_depo_id  int references public.depo(depo_id),
  hedef_depo_id   int references public.depo(depo_id),
  miktar          numeric(12,3) not null check (miktar > 0),        -- 2.3 satır 7
  durum           text not null check (durum in ('tamamlandı', 'yolda', 'reddedildi', 'bekliyor')),
  aciklama        text,
  ret_gerekcesi   text,
  kullanici_id    int not null references public.kullanici(kullanici_id),
  islem_tarihi    timestamptz not null default now(),
  -- Girişte yalnızca hedef, çıkışta yalnızca kaynak, transferde ikisi de dolu
  constraint depo_alanlari check (
       (hareket_turu = 'giriş'    and kaynak_depo_id is null     and hedef_depo_id is not null)
    or (hareket_turu = 'çıkış'    and kaynak_depo_id is not null and hedef_depo_id is null)
    or (hareket_turu = 'transfer' and kaynak_depo_id is not null and hedef_depo_id is not null
                                  and kaynak_depo_id <> hedef_depo_id)
    or (hareket_turu = 'düzeltme' and (kaynak_depo_id is null) <> (hedef_depo_id is null))
  )
);
create index stok_hareketi_urun_idx  on public.stok_hareketi (urun_id, islem_tarihi desc);
create index stok_hareketi_durum_idx on public.stok_hareketi (durum) where durum in ('yolda', 'bekliyor');

-- ---------- D5: Sayımlar ----------
create table public.sayim (
  sayim_id        bigint generated always as identity primary key,
  urun_id         int not null references public.urun(urun_id),
  depo_id         int not null references public.depo(depo_id),
  sistem_miktari  numeric(12,3) not null,
  sayilan_miktar  numeric(12,3) not null check (sayilan_miktar >= 0),
  fark            numeric(12,3) generated always as (sayilan_miktar - sistem_miktari) stored,
  aciklama        text not null,
  onay_durumu     text not null check (onay_durumu in ('bekliyor', 'onaylandı', 'reddedildi')),
  sayan_id        int not null references public.kullanici(kullanici_id),
  onaylayan_id    int references public.kullanici(kullanici_id),
  sayim_tarihi    timestamptz not null default now(),
  constraint sayan_onaylayamaz check (onaylayan_id is null or onaylayan_id <> sayan_id)
);
-- Aynı ürün ve depo için aynı anda yalnızca bir onay bekleyen sayım olabilir
create unique index sayim_tek_bekleyen on public.sayim (urun_id, depo_id) where onay_durumu = 'bekliyor';

-- ---------- Hareket kayıtları silinmez; düzeltme yeni kayıtla yapılır ----------
create or replace function public._hareket_koruma() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Hareket kayıtları silinemez; düzeltme yeni kayıtla yapılır.';
  end if;
  -- Güncellemede yalnızca durum ve ret gerekçesi değişebilir (yolda → tamamlandı/reddedildi, bekliyor → ...)
  if (new.islem_no, new.hareket_turu, new.urun_id, new.kaynak_depo_id, new.hedef_depo_id,
      new.miktar, new.kullanici_id, new.islem_tarihi)
     is distinct from
     (old.islem_no, old.hareket_turu, old.urun_id, old.kaynak_depo_id, old.hedef_depo_id,
      old.miktar, old.kullanici_id, old.islem_tarihi) then
    raise exception 'Kaydedilmiş hareketin bilgileri değiştirilemez.';
  end if;
  if old.durum not in ('yolda', 'bekliyor') then
    raise exception 'Sonuçlanmış hareketin durumu değiştirilemez.';
  end if;
  return new;
end $$;

create trigger stok_hareketi_koruma
  before update or delete on public.stok_hareketi
  for each row execute function public._hareket_koruma();

create or replace function public._sayim_koruma() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Sayım kayıtları silinemez.';
  end if;
  if old.onay_durumu <> 'bekliyor' then
    raise exception 'Sonuçlanmış sayım değiştirilemez.';
  end if;
  return new;
end $$;

create trigger sayim_koruma
  before update or delete on public.sayim
  for each row execute function public._sayim_koruma();
