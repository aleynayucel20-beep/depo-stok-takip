"""Veritabanı iş kuralı testleri (yerel PostgreSQL üzerinde).

Çalıştırma:  python3 -I tests/test_veritabani.py
Ortam değişkenleri: PGHOST, PGPORT, PGUSER (varsayılan /tmp, 5544, postgres)
Her çalıştırmada 'depo_test' veritabanı sıfırdan kurulur.
"""
import json, os, subprocess, sys, time, uuid
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
HOST = os.environ.get("PGHOST", "/tmp")
PORT = os.environ.get("PGPORT", "5544")
USER = os.environ.get("PGUSER", "postgres")
DB = "depo_test"
PSQL = ["psql", "-h", HOST, "-p", PORT, "-U", USER, "-v", "ON_ERROR_STOP=1", "-q", "-At"]

sonuclar = []


def psql(sql, db=DB, hata_bekle=False):
    p = subprocess.run(PSQL + ["-d", db, "-c", sql], capture_output=True, text=True)
    if p.returncode != 0 and not hata_bekle:
        raise RuntimeError(p.stderr)
    return p.stdout.strip(), p.stderr.strip(), p.returncode


def kurulum():
    psql(f"drop database if exists {DB}", db="postgres")
    psql(f"create database {DB}", db="postgres")
    for f in ["tests/supabase_taklit.sql", "supabase/01_sema.sql", "supabase/02_fonksiyonlar.sql",
              "supabase/03_guvenlik.sql", "supabase/04_ornek_veri.sql"]:
        p = subprocess.run(PSQL + ["-d", DB, "-f", str(KOK / f)], capture_output=True, text=True)
        if p.returncode != 0:
            raise RuntimeError(f"{f}: {p.stderr}")


def oturum_sql(kart):
    claims = json.dumps({"email": f"{kart.lower()}@depo.local", "role": "authenticated"})
    return f"set role authenticated; select set_config('request.jwt.claims', '{claims}', false);"


def cagir(kart, ifade):
    out, err, _ = psql(oturum_sql(kart) + f" select ({ifade})::text;")
    return json.loads(out.splitlines()[-1])


def deger(sql):
    return psql(sql)[0]


def stok(kod, depo):
    v = deger(f"select coalesce((select miktar from stok s join urun u using(urun_id) join depo d using(depo_id) "
              f"where u.urun_kodu='{kod}' and d.depo_adi='{depo}'),0)")
    return float(v)


def uid(kod):
    return int(deger(f"select urun_id from urun where urun_kodu='{kod}'"))


def did(ad):
    return int(deger(f"select depo_id from depo where depo_adi='{ad}'"))


def yeni_no():
    return str(uuid.uuid4())


def test(ad, kosul, detay=""):
    sonuclar.append((ad, bool(kosul), detay))
    print(("GEÇTİ  " if kosul else "KALDI  ") + ad + ("" if kosul else f"  → {detay}"))


def main():
    kurulum()
    D1, D2, D3 = did("Depo 1"), did("Depo 2"), did("Depo 3")
    M8, M10, RUL = uid("VID-M8"), uid("VID-M10"), uid("RUL-6204")

    # --- Şablon 7: Stok girişi
    r = cagir("PRS-001", f"stok_islemi('{yeni_no()}','giriş',{M8},{D1},30,'Mal kabul')")
    test("T1 Stok girişi: 120 + 30 = 150, hareket kaydı oluşur", r["kod"] == "KAYDEDILDI" and stok("VID-M8", "Depo 1") == 150, r)

    # --- 2.3 satır 1 / Şablon 7: Yetersiz stok
    r = cagir("PRS-001", f"stok_islemi('{yeni_no()}','çıkış',{M8},{D1},200,null)")
    test("T2 Yetersiz stok engellenir (2.3-1)", r["kod"] == "YETERSIZ_STOK" and stok("VID-M8", "Depo 1") == 150, r)
    test("T2b Mesaj: \"Depo 1'de 150 adet var, 200 adet çıkış yapılamaz.\"",
         r["mesaj"] == "Depo 1'de 150 adet var, 200 adet çıkış yapılamaz.", r["mesaj"])

    # --- 2.3 satır 2 ve 4: aynı işlem numarası iki kez
    no = yeni_no()
    r1 = cagir("PRS-001", f"stok_islemi('{no}','çıkış',{M8},{D1},5,'Üretime')")
    r2 = cagir("PRS-001", f"stok_islemi('{no}','çıkış',{M8},{D1},5,'Üretime')")
    adet = deger(f"select count(*) from stok_hareketi where islem_no='{no}'")
    test("T3 Çift gönderim tek kayıt oluşturur (2.3-2, 2.3-4)",
         r1["kod"] == "KAYDEDILDI" and r2["kod"] == "ZATEN_KAYITLI" and adet == "1" and stok("VID-M8", "Depo 1") == 145,
         (r1, r2, adet))

    # --- 2.3 satır 7: geçersiz miktar
    kodlar = [cagir("PRS-001", f"stok_islemi('{yeni_no()}','çıkış',{M8},{D1},{m},null)")["kod"]
              for m in ["0", "-5", "2.5", "null"]]
    test("T4 Geçersiz miktar (0, negatif, ondalık adet, boş) engellenir (2.3-7)",
         all(k == "GECERSIZ_MIKTAR" for k in kodlar), kodlar)

    # --- Şablon 7: Yetkisiz erişim
    r = cagir("PRS-001", f"stok_islemi('{yeni_no()}','çıkış',{RUL},{D3},1,null)")
    test("T5 Yetkisi olmayan depoda işlem engellenir", r["kod"] == "YETKISIZ_DEPO", r)
    r = cagir("PRS-001", "urun_kaydet(null,'X-1','Deneme','ADET',0)")
    test("T5b Personel ürün kartı açamaz", r["kod"] == "YETKISIZ", r)
    r = cagir("SRM-001", f"stok_islemi('{yeni_no()}','giriş',{M8},{D1},1,null)")
    test("T5c Sorumlu stok hareketi yapamaz (rol ayrımı)", r["kod"] == "YETKISIZ", r)
    _, err, rc = psql(oturum_sql("PRS-001") + f" update stok set miktar = 9999 where depo_id={D1};", hata_bekle=True)
    test("T5d Tabloya doğrudan yazma reddedilir (RLS / yetki)", rc != 0 and "permission denied" in err, err)
    _, err, rc = psql("set role anon; select oturum();", hata_bekle=True)
    test("T5e Giriş yapmamış kullanıcı fonksiyon çağıramaz", rc != 0 and "permission denied" in err, err)
    out, _, _ = psql(oturum_sql("PRS-001") + " select string_agg(distinct d.depo_adi, ',' order by d.depo_adi) from stok s join depo d using(depo_id);")
    test("T5f Personel yalnızca yetkili depolarının stoğunu görür (RLS)", out.splitlines()[-1] == "Depo 1,Depo 2", out)
    _, err, rc = psql(oturum_sql("PRS-001") + " select _stok_kilitle(1,1);", hata_bekle=True)
    test("T5g İç yardımcı fonksiyonlar istemciye kapalı", rc != 0 and "permission denied" in err, err)

    # --- 2.3 satır 9: mükerrer ürün kartı
    r = cagir("SRM-001", "urun_kaydet(null,' vid-m8 ','Başka cıvata','ADET',0)")
    test("T6 Mükerrer ürün kodu engellenir, harf/boşluk farkı aynı sayılır (2.3-9)",
         r["kod"] == "MUKERRER_KOD" and "VID-M8 – M8 cıvata" in r["mesaj"], r)
    r = cagir("SRM-001", "urun_kaydet(null,'pul-m8','M8 pul','ADET',100)")
    test("T6b Sorumlu yeni ürün kartı açar (kod büyük harfe çevrilir)",
         r["kod"] == "KAYDEDILDI" and deger("select count(*) from urun where urun_kodu='PUL-M8'") == "1", r)

    # --- Şablon 7: Transfer A→B ve 2.3 satır 6
    r = cagir("PRS-001", f"transfer_gonder('{yeni_no()}',{M8},{D1},{D2},10,'Hat besleme')")
    hid = r.get("hareket_id")
    test("T7 Transfer: kaynak düşer, miktar 'yolda', hedef henüz artmaz",
         r["kod"] == "YOLDA" and stok("VID-M8", "Depo 1") == 135 and stok("VID-M8", "Depo 2") == 20, r)
    r = cagir("PRS-002", f"transfer_teslim({hid}, true, null)")
    test("T7b Hedef depo personeli teslim alınca hedef artar", r["kod"] == "TESLIM_ALINDI" and stok("VID-M8", "Depo 2") == 30, r)
    r = cagir("PRS-002", f"transfer_teslim({hid}, true, null)")
    test("T7c Aynı transfer ikinci kez teslim alınamaz", r["kod"] == "SONUCLANMIS" and stok("VID-M8", "Depo 2") == 30, r)

    r = cagir("PRS-001", f"transfer_gonder('{yeni_no()}',{M8},{D1},{D3},15,null)")
    hid = r["hareket_id"]
    r2 = cagir("PRS-001", f"transfer_teslim({hid}, true, null)")
    test("T8 Gönderen, yetkisi olmayan hedef depo adına teslim alamaz", r2["kod"] == "YETKISIZ_DEPO", r2)
    r2 = cagir("PRS-002", f"transfer_teslim({hid}, false, '')")
    test("T8b Ret gerekçesiz yapılamaz", r2["kod"] == "GEREKCE_GEREKLI", r2)
    r2 = cagir("PRS-002", f"transfer_teslim({hid}, false, 'Hasarlı ambalaj')")
    gerekce = deger(f"select ret_gerekcesi from stok_hareketi where hareket_id={hid}")
    test("T8c Ret: miktar kaynağa iade edilir, gerekçe kaydedilir (2.3-6)",
         r2["kod"] == "IADE_EDILDI" and stok("VID-M8", "Depo 1") == 135 and gerekce == "Hasarlı ambalaj", (r2, gerekce))
    r = cagir("PRS-001", f"transfer_gonder('{yeni_no()}',{M8},{D1},{D1},1,null)")
    test("T8d Kaynak ve hedef aynı depo olamaz", r["kod"] == "GECERSIZ", r)

    # --- 2.3 satır 5: iki personel aynı anda son stoktan çıkış
    # Depo 2'deki RUL-6204 (12 adet): Ahmet 12 adet çıkarırken (işlem açık, 2 sn bekliyor)
    # Ayşe de ekranda 12 görüp 12 adet çıkarmaya çalışır.
    no_a, no_b = yeni_no(), yeni_no()
    a = subprocess.Popen(PSQL + ["-d", DB, "-c",
        oturum_sql("PRS-001") + f" begin; select stok_islemi('{no_a}','çıkış',{RUL},{D2},12,null,12)::text; select pg_sleep(2); commit;"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    time.sleep(0.7)
    t0 = time.time()
    rb = cagir("PRS-002", f"stok_islemi('{no_b}','çıkış',{RUL},{D2},12,null,12)")
    bekleme = time.time() - t0
    a.communicate()
    ra_kod = deger(f"select durum from stok_hareketi where islem_no='{no_a}'")
    test("T9 Eşzamanlı çıkış: ilk işlem kaydedilir, ikincisi kilidi bekleyip reddedilir (2.3-5)",
         ra_kod == "tamamlandı" and rb["kod"] == "STOK_DEGISTI" and stok("RUL-6204", "Depo 2") == 0 and bekleme > 0.8,
         (ra_kod, rb, bekleme))
    test("T9b Mesaj: \"Stok siz işlem yaparken değişti, güncel stok: 0 adet ...\"",
         rb["mesaj"].startswith("Stok siz işlem yaparken değişti, güncel stok: 0 adet"), rb["mesaj"])
    test("T9c Stok hiçbir koşulda negatife düşmez",
         deger("select count(*) from stok where miktar < 0") == "0")

    # --- 2.3 satır 13: kritik stok
    r = cagir("PRS-001", f"stok_islemi('{yeni_no()}','çıkış',{M8},{D1},90,'Üretime')")
    krit = cagir("SRM-001", "kritik_stoklar()")["liste"]
    var = any(k["urun_kodu"] == "VID-M8" and k["depo_adi"] == "Depo 1" for k in krit)
    test("T10 Çıkış sonrası kritik seviye: kayıt yapılır, uyarı döner, sorumlu listesinde işaretlenir (2.3-13)",
         r["kod"] == "KAYDEDILDI" and r["kritik"] is True and r["kalan"] == 45 and var, (r, krit))
    cagir("PRS-001", f"stok_islemi('{yeni_no()}','giriş',{M8},{D1},100,'Mal kabul')")
    krit = cagir("SRM-001", "kritik_stoklar()")["liste"]
    test("T10b Stok kritik seviyenin üzerine çıkınca işaret kendiliğinden kalkar",
         not any(k["urun_kodu"] == "VID-M8" and k["depo_adi"] == "Depo 1" for k in krit))

    # --- 2.3 satır 8 ve 10: sayım, bekletme ve onaylı düzeltme
    r = cagir("PRS-001", f"sayim_gir({M10},{D1},55,'')")
    test("T11 Sayım açıklamasız girilemez", r["kod"] == "ACIKLAMA_GEREKLI", r)
    r = cagir("PRS-001", f"sayim_gir({M10},{D1},55,'Kutuda eksik çıktı')")
    sid = r["sayim_id"]
    test("T11b Sayım farkı onaya gider, stok değişmez (2.3-8)",
         r["kod"] == "ONAY_BEKLIYOR" and stok("VID-M10", "Depo 1") == 60 and r["fark"] == -5, r)
    r = cagir("PRS-001", f"sayim_gir({M10},{D1},50,'tekrar')")
    test("T11c Aynı ürün–depo için ikinci bekleyen sayım açılamaz", r["kod"] == "SAYIM_ZATEN_BEKLIYOR", r)
    rc1 = cagir("PRS-001", f"stok_islemi('{yeni_no()}','çıkış',{M10},{D1},58,'Üretime')")
    rc2 = cagir("PRS-001", f"stok_islemi('{yeni_no()}','çıkış',{M10},{D1},10,'Üretime')")
    test("T12 Onay bekleyen sayım varken yeni hareketler bekletilir, stok değişmez (2.3-10)",
         rc1["kod"] == "BEKLETILDI" and rc2["kod"] == "BEKLETILDI" and stok("VID-M10", "Depo 1") == 60, (rc1, rc2))
    r = cagir("PRS-001", f"sayim_karar({sid}, true)")
    test("T12b Personel sayımı onaylayamaz", r["kod"] == "YETKISIZ", r)
    r = cagir("SRM-001", f"sayim_karar({sid}, true)")
    d1 = deger(f"select durum from stok_hareketi where hareket_id={rc1['hareket_id']}")
    d2 = deger(f"select durum from stok_hareketi where hareket_id={rc2['hareket_id']}")
    duz = deger("select count(*) from stok_hareketi where hareket_turu='düzeltme'")
    test("T12c Sorumlu onaylar: düzeltme kaydı oluşur, stok 55 olur; bekletilenler güncel stoğa göre işlenir "
         "(58 → reddedildi, 10 → tamamlandı, kalan 45)",
         r["kod"] == "ONAYLANDI" and duz == "1" and d1 == "reddedildi" and d2 == "tamamlandı"
         and stok("VID-M10", "Depo 1") == 45, (r, d1, d2, duz))
    r = cagir("PRS-001", f"sayim_gir({M10},{D1},45,'Kontrol sayımı')")
    test("T13 Fark yoksa sayım saklanır, onaya gitmez", r["kod"] == "FARK_YOK", r)
    r = cagir("PRS-001", f"sayim_gir({M10},{D1},40,'Fire')")
    cagir("SRM-001", f"sayim_karar({r['sayim_id']}, false)")
    test("T13b Sorumlu reddederse stok aynı kalır", stok("VID-M10", "Depo 1") == 45)

    # --- 2.3 satır 11: pasif hesap
    r = cagir("PRS-099", "oturum()")
    r2 = cagir("PRS-099", f"stok_islemi('{yeni_no()}','çıkış',{M8},{D1},1,null)")
    test("T14 Pasif hesap girişi engellenir, işlem yapamaz (2.3-11)",
         r["kod"] == "PASIF" and r["mesaj"] == "Hesabınız aktif değil." and r2["kod"] == "YETKISIZ", (r, r2))

    # --- Hareket kayıtları silinmez / değiştirilmez (yönetici hesabıyla bile)
    _, err, rc = psql("delete from stok_hareketi where hareket_id = 1;", hata_bekle=True)
    test("T15 Hareket kaydı silinemez (veritabanı sahibi bile)", rc != 0 and "silinemez" in err, err)
    _, err, rc = psql("update stok_hareketi set miktar = 1 where hareket_id = 1;", hata_bekle=True)
    test("T15b Kaydedilmiş hareketin miktarı değiştirilemez", rc != 0 and "değiştirilemez" in err, err)

    # --- Toplam stok korunumu: her ürün için stok + yolda = tamamlanan girişler − çıkışlar ± düzeltmeler
    fark = deger("""
      with h as (
        select urun_id,
          sum(case when hareket_turu='giriş' and durum='tamamlandı' then miktar
                   when hareket_turu='çıkış' and durum='tamamlandı' then -miktar
                   when hareket_turu='düzeltme' then case when hedef_depo_id is not null then miktar else -miktar end
                   else 0 end) beklenen,
          sum(case when hareket_turu='transfer' and durum='yolda' then miktar else 0 end) yolda
        from stok_hareketi group by urun_id)
      select count(*) from h
      where beklenen <> coalesce((select sum(miktar) from stok s where s.urun_id=h.urun_id),0) + yolda""")
    test("T16 Toplam stok korunur: depolardaki stok + yoldaki = hareketlerin toplamı", fark == "0", fark)

    # --- Okuma fonksiyonları
    r = cagir("PRS-001", "urun_ara('civata')")
    test("T17 Ürün adıyla arama Türkçe harfe duyarsız ('civata' → cıvata)",
         r["ok"] and len(r["urunler"]) >= 2, r)
    r = cagir("PRS-001", "urun_ara('VID-M8')")
    depolar = [s["depo_adi"] for s in r["urunler"][0]["stoklar"]]
    test("T17b Arama sonucu yalnızca yetkili depoları gösterir", depolar == ["Depo 1", "Depo 2"], depolar)
    for f in ["ana_ozet()", "hareket_gecmisi('',50)", "sayim_listesi()", "bekleyen_transferler()", "oturum()"]:
        for k in ["PRS-001", "SRM-001"]:
            r = cagir(k, f)
            test(f"T18 {f} [{k}] çalışır", r["ok"], r)

    gecen = sum(1 for _, ok, _ in sonuclar if ok)
    print(f"\n{gecen}/{len(sonuclar)} test geçti")
    sys.exit(0 if gecen == len(sonuclar) else 1)


if __name__ == "__main__":
    main()
