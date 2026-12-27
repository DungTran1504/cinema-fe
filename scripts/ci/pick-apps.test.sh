#!/usr/bin/env bash
# Test pick-apps.sh: ô tick của form "Run workflow" → mảng app theo thứ tự cố định.
set -u
DIR=$(cd "$(dirname "$0")" && pwd)
fail=0
check() {
  local got rc
  got=$(INPUTS=$2 bash "$DIR/pick-apps.sh" 2>/dev/null); rc=$?
  if [ "$got" = "$3" ] && [ "$rc" = "$4" ]; then echo "OK   $1"; else echo "SAI  $1: muốn '$3' (rc $4), nhận '$got' (rc $rc)"; fail=1; fi
}
check "tick một app" '{"env":"gcp","booking-web":false,"cinema-admin":true,"platform-admin":false,"tag":""}' '["cinema-admin"]' 0
check "tick cả ba, thứ tự cố định" '{"platform-admin":true,"cinema-admin":true,"booking-web":true}' '["booking-web","cinema-admin","platform-admin"]' 0
check "giá trị chuỗi \"true\" (gọi qua API)" '{"platform-admin":"true","booking-web":"false"}' '["platform-admin"]' 0
check "không tick ⇒ báo lỗi" '{"env":"gcp","booking-web":false}' 'Chưa chọn app nào để deploy' 1
exit $fail
