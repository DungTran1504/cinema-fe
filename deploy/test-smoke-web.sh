#!/usr/bin/env bash
# Test smoke-web.sh với một máy chủ giả đóng vai ingress: chạy đúng thì không SAI, hỏng kiểu nào thì SAI đúng dòng đó.
set -u
D=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d); SRV=
trap '[ -z "$SRV" ] || { kill "$SRV"; wait "$SRV"; } 2>/dev/null; rm -rf "$TMP"' EXIT
unset ACCESS
fail=0
check() { if eval "$2"; then echo "OK   $1"; else echo "SAI  $1"; sed 's/^/       | /' "$TMP/out"; fail=1; fi; }

cat > "$TMP/server.py" <<'PY'
import gzip, os, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TMP = sys.argv[1]
TITLES = {'web': 'Đặt vé xem phim', 'admin': 'Quản trị rạp', 'platform': 'Quản trị nền tảng'}
CSP = "default-src 'self'; script-src 'self'"
ACCESS = 'https://nhom.cloudflareaccess.com/cdn-cgi/access/login/x'


def page(app):
    return (f'<!doctype html><html><head><title>{TITLES[app]}</title>'
            '<link rel="stylesheet" href="styles-HOR4DEJE.css"></head><body>'
            '<link rel="modulepreload" href="chunk-HXLQCAV7.js">'
            '<script src="main-P75EXD4T.js" type="module"></script></body></html>').encode()


class Ingress(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):
        pass

    def reply(self, code, body=b'', ctype='text/plain', **headers):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        for k, v in headers.items():
            self.send_header(k.replace('_', '-'), v)
        self.end_headers()
        self.wfile.write(body)

    def index(self, app, bad):
        headers = {'Cache_Control': 'max-age=14400' if bad == 'cloudflare-nho-index' else 'no-cache'}
        if bad != 'thieu-csp':
            headers['Content_Security_Policy'] = CSP
        if bad != 'thieu-cookie':
            headers['Set_Cookie'] = 'cb-web=abc; Path=/; HttpOnly; SameSite=Lax'
        if bad == 'them-cookie':
            headers['Set-Cookie'] = '__cf_bm=xyz; Path=/'
        self.reply(200, page(app), 'text/html', **headers)

    def not_found(self):
        self.reply(404, b'<h1>404</h1>', 'text/html', Cache_Control='no-store')

    def do_GET(self):
        with open(f'{TMP}/bad') as f:
            bad, _, access = f.read().strip().partition(' ')
        host, path = self.headers['Host'].split(':')[0], self.path
        sub = host.split('.')[0]
        app = sub if sub in ('admin', 'platform') else 'web'
        js = b'export const a = 1;' * 50
        if access == '1' and (sub == 'platform' and bad != 'nen-tang-mo' or sub == 'pay' and path.startswith('/admin') and bad != 'nut-van-mo'):
            return self.reply(302, Location='https://la.example.com/' if bad == 'chuyen-huong-la' else ACCESS)
        if sub == 'pay' and path == '/assets/tokens.css':
            return self.not_found() if bad == 'thieu-assets' else self.reply(200, b':root{}', 'text/css')
        if sub == 'pay' and path.startswith('/admin'):
            return self.reply(404 if bad == 'nut-van-tat' else 401)
        if path.startswith(('/internal', '/actuator')):
            return self.index(app, bad) if bad == 'lo-noi-bo' and sub == 'pay' else self.not_found()
        if path == '/ws':
            if bad == 'ws-html':
                return self.index(app, bad)
            if self.headers.get('Upgrade') != 'websocket' or not self.headers.get('Sec-WebSocket-Key'):
                return self.reply(400)
            self.send_response(101)
            self.send_header('Upgrade', 'websocket')
            self.send_header('Connection', 'Upgrade')
            self.end_headers()
            self.wfile.flush()
            # WebSocket thật không tự đóng: curl phải tự hết giờ.
            if bad == 'dung':
                time.sleep(30)
            self.close_connection = True
            return
        if path.startswith('/api/'):
            if bad == 'api-html':
                return self.index(app, bad)
            if path == '/api/v1/core/public/tenant':
                ok = self.headers.get('X-Tenant') == 'may-xanh'
                return self.reply(200 if ok else 404, b'{"slug":"may-xanh"}', 'application/json')
            if bad == 'api-401-html':
                return self.reply(401, b'<html></html>', 'text/html')
            return self.reply(200 if bad == 'api-mo' else 401, b'{"code":"UNAUTHORIZED"}', 'application/json')
        if path.endswith('.js'):
            if path not in ('/chunk-HXLQCAV7.js', '/main-P75EXD4T.js'):
                return self.index(app, bad) if bad == 'chunk-html' else self.not_found()
            cache = 'no-cache' if bad == 'js-khong-nho' else 'public, max-age=31536000, immutable'
            if bad == 'khong-nen' or 'gzip' not in self.headers.get('Accept-Encoding', ''):
                return self.reply(200, js, 'text/javascript', Cache_Control=cache)
            return self.reply(200, gzip.compress(js), 'text/javascript', Cache_Control=cache, Content_Encoding='gzip')
        # Miền gốc: values k3d không khai, Traefik trả 404.
        if host == 'cinema.localhost' or (bad == 'thieu-mien-goc' and host == 'cinema.test'):
            return self.not_found()
        self.index('web' if bad == 'nham-app' else app, bad)


server = ThreadingHTTPServer(('127.0.0.1', 0), Ingress)
server.daemon_threads = True
with open(f'{TMP}/port.tmp', 'w') as f:
    f.write(str(server.server_port))
os.rename(f'{TMP}/port.tmp', f'{TMP}/port')
server.serve_forever()
PY
echo dung > "$TMP/bad"
python3 "$TMP/server.py" "$TMP" 2>"$TMP/server.err" & SRV=$!
for _ in $(seq 1 50); do [ -s "$TMP/port" ] && break; sleep 0.1; done
[ -s "$TMP/port" ] || { echo "máy chủ giả không lên: $(cat "$TMP/server.err")"; exit 1; }
PORT=$(cat "$TMP/port")

# curl bọc: mọi tên miền về máy chủ giả (không nhờ DNS), ghi lại tham số để kiểm hạn chờ.
CURL=$(command -v curl); mkdir "$TMP/bin"
cat > "$TMP/bin/curl" <<STUB
#!/bin/bash
echo "\$*" >> "$TMP/curl.log"
exec "$CURL" --noproxy '*' --resolve '*:$PORT:127.0.0.1' "\$@"
STUB
chmod +x "$TMP/bin/curl"

# go <kiểu hỏng> <http|https> <miền>: chạy smoke-web.sh, để lại $rc, $TMP/out, $sai (các dòng SAI).
go() {
  echo "$1 ${ACCESS:-}" > "$TMP/bad"; : > "$TMP/curl.log"
  PATH="$TMP/bin:$PATH" bash "$D/smoke-web.sh" "$2" "$3:$PORT" may-xanh > "$TMP/out" 2>&1; rc=$?
  sai=$(grep '^SAI' "$TMP/out")
}
# only <chuỗi>…: thoát 1 và chỉ các dòng này SAI.
only() {
  local w; [ $rc = 1 ] && [ "$(grep -c . <<< "$sai")" = $# ] || return 1
  for w in "$@"; do grep -qF -- "$w" <<< "$sai" || return 1; done
}
K=cinema.localhost G=cinema.test

go dung http $K
check "đúng (k3d) ⇒ không SAI, thoát 0" '[ $rc = 0 ] && [ -z "$sai" ] && [ "$(grep -c "^OK" "$TMP/out")" = 19 ]'
check "k3d: không đòi trang ở miền gốc" '[ $rc = 0 ] && ! grep -q "//$K:$PORT/" "$TMP/curl.log"'
check "mọi lần gọi curl có hạn chờ" '[ -s "$TMP/curl.log" ] && ! grep -v -- "--connect-timeout [0-9]* --max-time [0-9]*" "$TMP/curl.log" | grep -q .'
ACCESS=0 go xong http $G
check "ACCESS=0, đúng (tên miền thật) ⇒ không SAI, có kiểm miền gốc" '[ $rc = 0 ] && [ -z "$sai" ] && grep -q "^OK .*//$G:$PORT/ " "$TMP/out"'
ACCESS=1 go xong http $G
check "ACCESS=1, trang nền tảng và nút vặn về Access ⇒ không SAI" '[ $rc = 0 ] && [ -z "$sai" ] && [ "$(grep -c "^OK.*Cloudflare Access" "$TMP/out")" = 2 ]'

go xong http $G
check "tên miền thật mà quên ACCESS ⇒ vẫn đòi Access, trang nền tảng và nút vặn đang mở là SAI" 'only "platform.$G:$PORT/ " "pay.$G:$PORT/admin/chaos" && [ "$(grep -c "KHÔNG qua Access" <<< "$sai")" = 2 ]'

T="may-xanh.$K:$PORT" A="admin.$K:$PORT" P="platform.$K:$PORT" Y="pay.$K:$PORT"
go api-html http $K
check "/api trả HTML 200 ⇒ SAI ba dòng API" 'only "$T/api/v1/core/public/tenant" "$A/api/v1/core/admin/cinemas" "$P/api/v1/core/platform/tenants"'
go chunk-html http $K
check "chunk lạ trả index.html 200 ⇒ SAI" 'only "$T/chunk-KHONGCO0.js"'
go thieu-csp http $K
check "thiếu CSP ⇒ SAI hai trang khách" 'only "$T/ " "$T/don/x/ve"'
go thieu-cookie http $K
check "không có cookie giữ khách ở một pod ⇒ SAI" 'only "$T/ "'
go them-cookie http $K
check "Cloudflare thêm cookie riêng phía sau ⇒ vẫn đạt" '[ $rc = 0 ] && [ -z "$sai" ]'
go cloudflare-nho-index http $K
check "index.html không no-cache ⇒ SAI hai trang khách" 'only "$T/ " "$T/don/x/ve"'
go nham-app http $K
check "admin, platform ra trang khách ⇒ SAI" 'only "$A/ " "$P/ "'
go js-khong-nho http $K
check "file JS không immutable ⇒ SAI" 'only "$T/chunk-HXLQCAV7.js"'
go khong-nen http $K
check "file JS không nén ⇒ SAI" 'only "$T/chunk-HXLQCAV7.js"'
go api-mo http $K
check "API quản trị trả 200 khi không có token ⇒ SAI" 'only "$A/api/v1/core/admin/cinemas" "$P/api/v1/core/platform/tenants"'
go api-401-html http $K
check "401 mà là HTML ⇒ SAI" 'only "$A/api/v1/core/admin/cinemas" "$P/api/v1/core/platform/tenants"'
go ws-html http $K
check "/ws trả HTML thay vì 101 ⇒ SAI" 'only "$T/ws"'
go thieu-assets http $K
check "trang thanh toán thiếu CSS ⇒ SAI" 'only "$Y/assets/tokens.css"'
go nut-van-tat http $K
check "nút vặn không trả 401 ⇒ SAI" 'only "$Y/admin/chaos"'
go lo-noi-bo http $K
check "/internal, /actuator không 404 ⇒ SAI" 'only "$Y/internal/x" "$Y/actuator/health"'
ACCESS=0 go thieu-mien-goc http $G
check "miền gốc không ra trang khách ⇒ SAI" 'only "//$G:$PORT/ "'
ACCESS=true go xong http $G
check "ACCESS=true ⇒ vẫn kiểm Access, trang đang mở là SAI" 'only "platform.$G:$PORT/ " "pay.$G:$PORT/admin/chaos"'
ACCESS=1 go nen-tang-mo http $G
check "ACCESS=1 mà trang nền tảng trả 200 ⇒ SAI, nói rõ đang mở" 'only "platform.$G:$PORT/ " && grep -q "KHÔNG qua Access" <<< "$sai"'
ACCESS=1 go nut-van-mo http $G
check "ACCESS=1 mà nút vặn trả 401 ⇒ SAI, nói rõ đang mở" 'only "pay.$G:$PORT/admin/chaos" && grep -q "KHÔNG qua Access" <<< "$sai"'
ACCESS=1 go chuyen-huong-la http $G
check "ACCESS=1 mà 302 về chỗ khác ⇒ SAI" 'only "platform.$G:$PORT/ " "pay.$G:$PORT/admin/chaos"'
go dung https $K
check "https: gọi https://, không kết nối được ⇒ SAI hết, thoát 1" '[ $rc = 1 ] && [ -n "$sai" ] && ! grep -q "^OK" "$TMP/out" && ! grep -q "http://" "$TMP/curl.log"'
: > "$TMP/curl.log"
bash "$D/smoke-web.sh" ftp $K may-xanh > "$TMP/out" 2>&1; rc=$?
check "tham số lạ ⇒ thoát 2" '[ $rc = 2 ]'
bash "$D/smoke-web.sh" http $K > "$TMP/out" 2>&1; rc=$?
check "thiếu tên rạp ⇒ thoát 2" '[ $rc = 2 ]'
exit $fail
