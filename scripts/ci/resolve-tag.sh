#!/usr/bin/env bash
# resolve-tag.sh <app> — tag image GHCR để deploy. TAG có ⇒ kiểm dạng và kiểm tồn tại rồi dùng (cho phép quay về bản cũ);
# TAG trống ⇒ image của đúng commit HEAD.
# env: OWNER, TOKEN (GITHUB_TOKEN quyền packages: read), TAG.
set -euo pipefail
app=${1:?app}
# CI chỉ đẩy tag 12 ký tự SHA; kiểm trước vì TAG do người bấm gõ, còn đi tiếp sang grep và helm --set.
[[ -z "${TAG:-}" || "$TAG" =~ ^[0-9a-f]{12}$ ]] || { echo "tag phải là 12 ký tự đầu của mã commit" >&2; exit 1; }
repo="${OWNER:?OWNER}/cinema-fe-$app"
repo=$(printf '%s' "$repo" | tr '[:upper:]' '[:lower:]')
tok=$(curl -fsS -u "x:${TOKEN:?TOKEN}" "https://ghcr.io/token?scope=repository:$repo:pull" | jq -r .token)
tags=$(curl -fsS -H "Authorization: Bearer $tok" "https://ghcr.io/v2/$repo/tags/list?n=1000" 2>/dev/null | jq -r '.tags[]?' || true)
[ -n "$tags" ] || { echo "$app chưa có image nào trên ghcr.io/$repo" >&2; exit 1; }
if [ -n "${TAG:-}" ]; then
  grep -qx -- "$TAG" <<< "$tags" || { echo "ghcr.io/$repo không có image tag $TAG" >&2; exit 1; }
  echo "$TAG"; exit 0
fi
# CI đóng image ở mọi commit của main: commit mới nhất chưa có nghĩa là CI còn chạy hoặc đỏ. Dừng, không lặng lẽ lấy bản cũ.
t=$(git rev-parse HEAD); t=${t::12}
grep -qx -- "$t" <<< "$tags" || { echo "$app: commit $t chưa có image (CI còn chạy hoặc đỏ). Chờ CI xanh, hoặc điền tag muốn dùng." >&2; exit 1; }
echo "$t"
