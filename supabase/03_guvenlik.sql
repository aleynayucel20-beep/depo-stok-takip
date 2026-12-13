-- =====================================================================
-- Mobil Depo ve Stok Takip Sistemi — 03: Güvenlik (Row Level Security ve yetkiler)
-- Kılavuz §8: rol bazlı en az yetki. İstemci (telefon) yalnızca yayınlanabilir
-- (anon/publishable) anahtarı kullanır; tablolara doğrudan YAZAMAZ.
-- =====================================================================

alter table public.depo                 enable row level security;
alter table public.kullanici            enable row level security;
alter table public.kullanici_depo_yetki enable row level security;
alter table public.urun                 enable row level security;
alter table public.stok                 enable row level security;
alter table public.stok_hareketi        enable row level security;
alter table public.sayim                enable row level security;

-- Okuma politikaları (yalnızca giriş yapmış kullanıcılar)
create policy depo_oku on public.depo for select to authenticated using (true);
create policy urun_oku on public.urun for select to authenticated using (true);
create policy kullanici_oku on public.kullanici for select to authenticated
  using (lower(qr_kod) || '@depo.local' = lower(coalesce(auth.jwt() ->> 'email', '')) or public._sorumlu_mu());
create policy yetki_oku on public.kullanici_depo_yetki for select to authenticated
  using (kullanici_id = (public._ben()).kullanici_id or public._sorumlu_mu());
create policy stok_oku on public.stok for select to authenticated
  using (public._yetkili_depo(depo_id));
create policy hareket_oku on public.stok_hareketi for select to authenticated
  using (public._yetkili_depo(kaynak_depo_id) or public._yetkili_depo(hedef_depo_id));
create policy sayim_oku on public.sayim for select to authenticated
  using (public._yetkili_depo(depo_id));
-- Ekleme / güncelleme / silme politikası YOKTUR → doğrudan yazma reddedilir.

-- Tablo yetkileri: anonim kullanıcı hiçbir şey göremez; giriş yapan yalnızca okuyabilir
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;

-- Fonksiyon yetkileri: yalnızca giriş yapmış kullanıcılar çağırabilir
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;

-- İç yardımcıların bir kısmı tek başına çağrılırsa veri değiştirebilir; istemciye kapat
revoke execute on function public._stok_kilitle(int, int)        from authenticated;
revoke execute on function public._stok_kilitle_oku(int, int)    from authenticated;
revoke execute on function public._bekleyenleri_isle(int, int)   from authenticated;

-- Sonradan eklenecek tablo/fonksiyonlar için varsayılanı da kapat
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;
