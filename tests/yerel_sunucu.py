"""Yerel deneme sunucusu (yalnızca geliştirme/test içindir, Supabase'in yerini TUTMAZ).

Supabase'in iki uç noktasını taklit eder ve yerel PostgreSQL'e bağlanır:
  POST /auth/v1/token?grant_type=password|refresh_token   (Supabase Auth)
  POST /auth/v1/logout
  POST /rest/v1/rpc/<fonksiyon>                            (PostgREST)
Diğer istekler uygulama dosyalarını sunar.

Kullanım: python3 -I tests/yerel_sunucu.py [port] [veritabani]
Sunucu, js/config.js dosyasını yerel adresle değiştirerek sunar (gerçek dosyaya dokunmaz).
"""
import base64, json, os, subprocess, sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

KOK = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
DB = sys.argv[2] if len(sys.argv) > 2 else "depo_test"
PSQL = ["psql", "-h", os.environ.get("PGHOST", "/tmp"), "-p", os.environ.get("PGPORT", "5544"),
        "-U", "postgres", "-d", DB, "-v", "ON_ERROR_STOP=1", "-q", "-At"]
ANAHTAR = "yerel-test-anahtari"


def sql(komut):
    p = subprocess.run(PSQL + ["-c", komut], capture_output=True, text=True)
    return p.returncode, p.stdout.strip(), p.stderr.strip()


def lit(s):
    return "'" + str(s).replace("'", "''") + "'"


ARG = {}


def arg_tipleri(fn):
    if fn not in ARG:
        rc, out, _ = sql(f"select coalesce(array_to_json(proargnames)::text, '[]') || '|' || coalesce(array_to_json(proargtypes::regtype[]::text[])::text, '[]') "
                         f"from pg_proc where proname = {lit(fn)} and pronamespace = 'public'::regnamespace")
        if rc or not out:
            return None
        a, t = out.split("|")
        ARG[fn] = list(zip(json.loads(a) or [], json.loads(t) or []))
    return ARG[fn]


def token_uret(eposta):
    return "yerel." + base64.urlsafe_b64encode(eposta.encode()).decode()


def token_coz(tok):
    try:
        return base64.urlsafe_b64decode(tok.split(".", 1)[1].encode()).decode()
    except Exception:
        return None


class Isleyici(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(KOK), **k)

    def log_message(self, *a):
        pass

    def json_yaz(self, kod, veri):
        b = json.dumps(veri, ensure_ascii=False).encode()
        self.send_response(kod)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        if urlparse(self.path).path == "/js/config.js":
            b = (f'window.DEPO_AYAR = {{ SUPABASE_URL: "http://localhost:{PORT}", SUPABASE_ANAHTAR: "{ANAHTAR}" }};').encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript")
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)
            return
        return super().do_GET()

    def do_POST(self):
        u = urlparse(self.path)
        n = int(self.headers.get("Content-Length") or 0)
        govde = json.loads(self.rfile.read(n) or b"{}")
        if self.headers.get("apikey") != ANAHTAR:
            return self.json_yaz(401, {"message": "Invalid API key"})

        if u.path == "/auth/v1/token":
            if "refresh_token" in u.query:
                e = token_coz(govde.get("refresh_token", ""))
            else:
                e = (govde.get("email") or "").lower()
                rc, out, _ = sql(f"select count(*) from auth.users where email = {lit(e)} and "
                                 f"encrypted_password = extensions.crypt({lit(govde.get('password', ''))}, encrypted_password)")
                if out != "1":
                    return self.json_yaz(400, {"error": "invalid_grant", "error_description": "Invalid login credentials"})
            if not e:
                return self.json_yaz(400, {"error": "invalid_grant"})
            t = token_uret(e)
            return self.json_yaz(200, {"access_token": t, "refresh_token": t, "expires_in": 3600, "token_type": "bearer", "user": {"email": e}})

        if u.path == "/auth/v1/logout":
            self.send_response(204)
            self.end_headers()
            return

        if u.path.startswith("/rest/v1/rpc/"):
            fn = u.path.rsplit("/", 1)[1]
            yetki = self.headers.get("Authorization", "")
            eposta = token_coz(yetki[7:]) if yetki.startswith("Bearer ") else None
            if not eposta:
                return self.json_yaz(401, {"message": "JWT expired"})
            tipler = arg_tipleri(fn)
            if tipler is None:
                return self.json_yaz(404, {"message": f"Could not find the function public.{fn}"})
            argumanlar = []
            for ad, tip in tipler:
                if ad in govde:
                    v = govde[ad]
                    argumanlar.append(f"{ad} := " + ("null" if v is None else f"{lit(v if not isinstance(v, bool) else str(v).lower())}::{tip}"))
            claims = json.dumps({"email": eposta, "role": "authenticated"})
            rc, out, err = sql(f"set role authenticated; select set_config('request.jwt.claims', {lit(claims)}, false); "
                               f"select public.{fn}({', '.join(argumanlar)})::text;")
            if rc:
                kod = 403 if "permission denied" in err else 400
                return self.json_yaz(kod, {"message": err.split("ERROR:")[-1].strip().splitlines()[0]})
            return self.json_yaz(200, json.loads(out.splitlines()[-1]))

        self.json_yaz(404, {"message": "bulunamadı"})


if __name__ == "__main__":
    print(f"http://localhost:{PORT}  (veritabanı: {DB})")
    ThreadingHTTPServer(("127.0.0.1", PORT), Isleyici).serve_forever()
