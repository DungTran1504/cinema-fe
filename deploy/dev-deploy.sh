#!/usr/bin/env bash
# Đường dev: build ba app, đóng image, import vào k3d, deploy bằng deploy.sh. SKIP_BUILD=1 để bỏ bước build.
set -euo pipefail
D=$(cd "$(dirname "$0")" && pwd)
APPS="booking-web cinema-admin platform-admin"
if [ "${SKIP_BUILD:-}" != 1 ]; then
  (cd "$D/.." && npm run build)
  for a in $APPS; do "$D/build-image.sh" "$a" "cinema-fe/$a:dev"; done
fi
k3d image import -c cinema $(for a in $APPS; do printf 'cinema-fe/%s:dev ' "$a"; done)
# Tag dev không đổi ⇒ thêm annotation để ép rollout lấy image vừa import.
rev=$(date +%s)
for a in $APPS; do
  IMAGE_REGISTRY= "$D/deploy.sh" "$a" dev k3d --set-string podAnnotations.rev="$rev"
done
echo "đường dev đã deploy"
