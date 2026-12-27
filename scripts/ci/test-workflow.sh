#!/usr/bin/env bash
# Kiểm tĩnh workflow (actionlint kiểm cú pháp riêng): ci chỉ kiểm + build image, deploy bấm tay từng app.
# Repo công khai + runner tự host: không sự kiện nào ngoài bấm tay được chạy trên runner đó.
set -u
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
W=$ROOT/.github/workflows/ci.yml
DEP=$ROOT/.github/workflows/deploy.yml
fail=0
check() { if eval "$2"; then echo "OK   $1"; else echo "SAI  $1"; fail=1; fi; }
job() { awk -v j="  $2:" '$0 == j {on=1; print; next} on && /^  [a-z][a-z0-9-]*:$/ {exit} on' "$1" 2>/dev/null; }
# top <khóa>: khối cấp ngoài cùng của workflow.
top() { awk -v k="$2:" 'index($0, k) == 1 {on=1; print; next} on && /^[^ #]/ {exit} on && NF && !/^ *#/' "$1" 2>/dev/null; }
# input <tên>: khối khai báo một ô của form.
input() { awk -v j="      $1:" '$0 == j {on=1; print; next} on && NF { match($0, /^ */); if (RLENGTH <= 6) exit } on' "$DEP" 2>/dev/null; }
# runs <file>: chữ của mọi lệnh run (một dòng hoặc khối |).
runs() {
  awk '{ match($0, /^ */); n = RLENGTH }
    on && NF && n <= ind { on = 0 }
    on { print; next }
    /^ *(- )?run:/ { ind = n + ($1 == "-" ? 2 : 0); if ($NF ~ /^[|>][-+0-9]*$/) on = 1; else print }' "$1" 2>/dev/null
}
CI=$(job "$W" ci); IMG=$(job "$W" image); PLAN=$(job "$DEP" plan); RUN=$(job "$DEP" deploy)

check "ci: chạy khi có PR và khi push main" 'top "$W" on | grep -q "^  pull_request:" && top "$W" on | grep -A1 "^  push:" | grep -q "branches: \[main\]"'
check "ci: không có sự kiện nào khác" '[ "$(top "$W" on | grep -E "^  [a-z_]+:" | tr -d " " | sort | tr -d "\n")" = "pull_request:push:" ]'
check "ci: quyền mặc định chỉ contents: read" '[ "$(top "$W" permissions | tr -d " \n")" = "permissions:contents:read" ]'
check "ci: PR mới huỷ bản cũ, push main không chung nhóm" 'top "$W" concurrency | grep -q "github.run_id" && top "$W" concurrency | grep -q "cancel-in-progress: \${{ github.event_name == .pull_request. }}"'
check "ngoài deploy.yml, không workflow nào nhắc tới runner tự host" '[ -f "$W" ] && ! find "$ROOT/.github/workflows" -type f ! -name deploy.yml -exec grep -lE "self-hosted|cinema-(gcp|k3d)" {} + | grep -q .'
check "ci: chỉ job image có packages: write" '[ "$(grep -c ": write" "$W")" = 1 ] && grep -q "packages: write" <<< "$IMG" && ! grep -q "write-all" "$W"'
check "ci: job image chỉ khi push main, sau job ci" 'grep -qF "if: github.event_name == '\''push'\'' && github.ref == '\''refs/heads/main'\''" <<< "$IMG" && grep -q "^    needs: ci$" <<< "$IMG"'
check "ci: giữ các bước cũ, timeout 20 phút" '(for s in "npm ci" "npm run lint" "npm test" "npm run test:tz" "npm run build"; do grep -qx "      - run: $s" <<< "$CI" || exit 1; done) && grep -q "timeout-minutes: 20$" <<< "$CI"'
check "ci: Helm ghim 4.3.3" 'grep -A2 "azure/setup-helm@" <<< "$CI" | grep -q "version: v4.3.3$"'
check "ci: chạy đủ test script, render cả k3d lẫn gcp" '(for s in scripts/ci/\*.test.sh scripts/ci/test-workflow.sh deploy/test-deploy.sh deploy/test-build-image.sh deploy/test-smoke-web.sh deploy/test-render.sh; do grep -qF "$s" <<< "$CI" || exit 1; done) && grep -q "for e in k3d gcp" <<< "$CI"'
check "ci: build và test-image đủ ba app" 'grep -q "for app in booking-web cinema-admin platform-admin" <<< "$CI" && grep -q "deploy/build-image.sh" <<< "$CI" && grep -q "deploy/test-image.sh" <<< "$CI"'
check "ci: artifact dist chỉ khi push main, giữ 3 ngày" 'grep -B1 -A8 "actions/upload-artifact@" <<< "$CI" | grep -qF "if: github.event_name == '\''push'\'' && github.ref == '\''refs/heads/main'\''" && grep -q "retention-days: 3$" <<< "$CI" && grep -q "path: dist$" <<< "$CI"'
check "ci: job image lấy artifact về đúng thư mục dist, không build lại" 'grep -A3 "actions/download-artifact@" <<< "$IMG" | grep -q "path: dist$" && ! grep -q "npm " <<< "$IMG"'
check "ci: đăng nhập ghcr.io bằng GITHUB_TOKEN, có buildx" 'grep -q "docker/setup-buildx-action@" <<< "$IMG" && grep -q "registry: ghcr.io$" <<< "$IMG" && grep -qF "password: \${{ secrets.GITHUB_TOKEN }}" <<< "$IMG"'
check "ci: đẩy cinema-fe-<app>:<12 ký tự SHA>, owner viết thường" 'grep -qF "OWNER=\${GITHUB_REPOSITORY_OWNER,,}" <<< "$IMG" && grep -qF "TAG=\${GITHUB_SHA::12}" <<< "$IMG" && grep -qF "\"ghcr.io/\$OWNER/cinema-fe-\$app:\$TAG\" --push" <<< "$IMG" && grep -q "for app in booking-web cinema-admin platform-admin" <<< "$IMG"'

check "deploy: chỉ chạy tay (workflow_dispatch)" '[ "$(top "$DEP" on | grep -E "^  [a-z_]+:" | tr -d " \n")" = "workflow_dispatch:" ]'
check "deploy: ô env chọn gcp hoặc k3d" 'input env | grep -q "type: choice" && input env | grep -q "options: \[gcp, k3d\]"'
check "deploy: ba ô tick boolean, mặc định không tick" '(for a in booking-web cinema-admin platform-admin; do input $a | grep -q "type: boolean" && input $a | grep -q "default: false" || exit 1; done)'
check "deploy: ô tag là chữ, mặc định trống" 'input tag | grep -q "type: string" && input tag | grep -q "default: '\'''\''"'
check "deploy: quyền mặc định chỉ contents: read, không quyền ghi" '[ "$(top "$DEP" permissions | tr -d " \n")" = "permissions:contents:read" ] && [ -f "$DEP" ] && ! grep -qE ": write|write-all" "$DEP"'
check "deploy: chỉ job deploy chạy trên runner tự host, nhãn theo môi trường" 'grep -qF "runs-on: [self-hosted, \"cinema-\${{ inputs.env }}\"]" <<< "$RUN" && [ "$(grep -c "self-hosted," "$DEP")" = 1 ]'
check "deploy: chọn app bằng pick-apps.sh, tìm tag bằng resolve-tag.sh" 'grep -q "scripts/ci/pick-apps.sh" <<< "$PLAN" && grep -q "scripts/ci/resolve-tag.sh" <<< "$PLAN" && grep -q "fetch-depth: 0" <<< "$PLAN"'
check "deploy: job deploy có timeout, đủ lịch sử git, không để token trên runner" 'grep -q "timeout-minutes: 20$" <<< "$RUN" && grep -q "fetch-depth: 0" <<< "$RUN" && grep -q "persist-credentials: false" <<< "$RUN"'
check "deploy: mỗi app một nhóm concurrency, không huỷ ngang" 'grep -qF "group: deploy-\${{ inputs.env }}-\${{ matrix.app }}" <<< "$RUN" && grep -q "cancel-in-progress: false" <<< "$RUN"'
check "deploy: để trống tag thì không ghi đè bản mới hơn" 'grep -qF "SKIP_IF_OLDER: \${{ inputs.tag == '\'''\'' && '\''1'\'' || '\''0'\'' }}" <<< "$RUN" && grep -qF "deploy/deploy.sh \"\$APP\" \"\$TAG\" \"\$DEPLOY_ENV\"" <<< "$RUN"'
# Giá trị người bấm gõ chỉ được vào lệnh qua env.
check "không lệnh run nào chèn \${{ }} thẳng vào shell" '[ -f "$DEP" ] && [ -n "$(runs "$DEP")" ] && ! { runs "$W"; runs "$DEP"; } | grep -qF "\${{"'
exit $fail
