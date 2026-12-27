#!/usr/bin/env bash
# Kiểm bản render của chart cinema-web (values chung + môi trường). ENV=k3d|gcp. In OK/SAI; có SAI thì exit 1.
set -u
D=$(cd "$(dirname "$0")" && pwd)
ENV=${ENV:-k3d}
APPS="booking-web cinema-admin platform-admin"
case $ENV in
  k3d) REP=1 TOL=0 X=cinema.localhost ;;
  # Miền lấy từ values, nên điền tên miền thật rồi vẫn chạy được.
  gcp) REP=2 TOL=1 X=$(sed -n 's/^ *hosts:.*admin\.\([A-Za-z0-9.-]*\).*/\1/p' "$D/values/gcp/cinema-admin.yaml") ;;
  *) echo "ENV lạ: $ENV"; exit 2 ;;
esac
fail=0
check() { if eval "$2"; then echo "OK   $1"; else echo "SAI  $1"; fail=1; fi; }
render() {
  helm template "$1" "$D/helm/cinema-web" -n cinema -f "$D/values/$1.yaml" -f "$D/values/$ENV/$1.yaml" \
    --set image.repository="cinema-fe/$1" --set image.tag=dev 2>&1
}
# doc <kind>: đúng một manifest trong bản render của app đang xét.
doc() {
  awk -v k="kind: $1" '/^---/{if(hit)printf "%s",buf; buf="";hit=0;next} {buf=buf $0 "\n"; if($0==k)hit=1} END{if(hit)printf "%s",buf}' <<< "$OUT"
}
# list <khóa>: các giá trị của khóa, theo thứ tự, cách nhau một dấu cách.
list() { sed -n "s|^[ -]*$1: *||p" | tr -d '"' | tr '\n' ' ' | sed 's/ $//'; }
prio() { list traefik.ingress.kubernetes.io/router.priority <<< "$ING"; }

for app in $APPS; do
  case $app in
    booking-web) PRIO=1; HOSTS="*.$X"; [ "$ENV" = gcp ] && HOSTS="*.$X $X" ;;
    cinema-admin) PRIO=2 HOSTS="admin.$X" ;;
    platform-admin) PRIO=2 HOSTS="platform.$X" ;;
  esac
  OUT=$(render "$app")
  DEP=$(doc Deployment); SVC=$(doc Service); ING=$(doc Ingress); NP=$(doc NetworkPolicy); PDB=$(doc PodDisruptionBudget)
  [ -n "$DEP" ] || echo "$OUT"

  check "$app: helm lint sạch" 'helm lint --strict "$D/helm/cinema-web" -f "$D/values/$app.yaml" -f "$D/values/$ENV/$app.yaml" >/dev/null 2>&1'
  check "$app: $REP bản" '[ "$(list replicas <<< "$DEP")" = "$REP" ]'
  check "$app: image cinema-fe/$app:dev, kéo bằng ghcr-pull" '[ "$(list image <<< "$DEP")" = "cinema-fe/$app:dev" ] && grep -A1 "imagePullSecrets:" <<< "$DEP" | grep -q "name: ghcr-pull"'
  check "$app: host đúng là $HOSTS" '[ "$(list host <<< "$ING")" = "$HOSTS" ]'
  check "$app: chỉ có path / (không /api, không /ws)" '[ "$(list path <<< "$ING" | tr " " "\n" | sort -u)" = / ]'
  check "$app: độ ưu tiên router $PRIO" '[ "$(prio)" = "$PRIO" ]'
  # Luật ngắn nhất của API cũng dài hơn 30 ký tự; bằng hay vượt là trang giành mất /api, /ws.
  check "$app: độ ưu tiên nhỏ hơn 30, luôn thua route API" '[ "$(prio)" -gt 0 ] 2>/dev/null && [ "$(prio)" -lt 30 ]'
  check "$app: ingress trỏ Service $app, cổng http ⇒ 8080" 'grep -A3 "service:" <<< "$ING" | grep -q "name: $app$" && grep -q "^  name: $app$" <<< "$SVC" && [ "$(list port <<< "$SVC")" = 8080 ] && [ "$(list containerPort <<< "$DEP")" = 8080 ]'
  check "$app: giữ khách ở một pod bằng cookie (index.html bản này không xin file của bản kia lúc thay bản)" 'grep -q "^    traefik.ingress.kubernetes.io/service.sticky.cookie: \"true\"$" <<< "$SVC" && grep -q "service.sticky.cookie.name: cb-web$" <<< "$SVC" && grep -q "service.sticky.cookie.httponly: \"true\"$" <<< "$SVC" && grep -q "service.sticky.cookie.samesite: lax$" <<< "$SVC"'
  check "$app: Service, Deployment, NetworkPolicy, PDB cùng chọn một nhãn" '[ "$(for m in "$SVC" "$DEP" "$NP" "$PDB"; do grep -c "app.kubernetes.io/name: $app$" <<< "$m"; done | tr "\n" " ")" = "2 4 2 2 " ]'
  check "$app: thay bản không giảm bản nào, bản mới lên cùng lúc" 'grep -q "maxUnavailable: 0$" <<< "$DEP" && grep -q "maxSurge: 100%$" <<< "$DEP"'
  check "$app: chờ 5 giây trước khi tắt" 'grep -A2 "preStop:" <<< "$DEP" | grep -q "seconds: 5$"'
  check "$app: readiness và liveness hỏi /healthz" '[ "$(list path <<< "$DEP")" = "/healthz /healthz" ] && grep -q "readinessProbe:" <<< "$DEP" && grep -q "livenessProbe:" <<< "$DEP"'
  check "$app: không chạy root, uid 101" 'grep -q "runAsNonRoot: true" <<< "$DEP" && grep -q "runAsUser: 101$" <<< "$DEP"'
  check "$app: ổ gốc chỉ đọc, /tmp là emptyDir" 'grep -q "readOnlyRootFilesystem: true" <<< "$DEP" && [ "$(list mountPath <<< "$DEP")" = /tmp ] && grep -q "emptyDir:" <<< "$DEP"'
  check "$app: bỏ hết capability, không leo quyền" 'grep -A1 "drop:" <<< "$DEP" | grep -q -- "- ALL" && grep -q "allowPrivilegeEscalation: false" <<< "$DEP"'
  check "$app: không gắn token của service account" 'grep -q "automountServiceAccountToken: false" <<< "$DEP"'
  check "$app: xin 10m CPU, 16Mi; trần 64Mi" '[ "$(list cpu <<< "$DEP")" = 10m ] && [ "$(list memory <<< "$DEP" | tr " " "\n" | sort | tr "\n" " ")" = "16Mi 64Mi " ]'
  check "$app: trải nút, tính riêng từng bản" 'grep -q "topologyKey: kubernetes.io/hostname" <<< "$DEP" && grep -A1 "matchLabelKeys:" <<< "$DEP" | grep -q -- "- pod-template-hash"'
  if [ $TOL = 1 ]; then
    check "$app: rời nút chết sau 30 giây" '[ "$(list tolerationSeconds <<< "$DEP")" = "30 30" ]'
  else
    check "$app: không đặt toleration riêng" '[ -n "$DEP" ] && ! grep -q "toleration" <<< "$DEP"'
  fi
  check "$app: vào chỉ từ Traefik của kube-system, cổng 8080" '[ "$(grep -cE "^ *- (namespaceSelector|podSelector|ipBlock):" <<< "$NP")" = 1 ] && grep -q "kubernetes.io/metadata.name: kube-system" <<< "$NP" && grep -q "app.kubernetes.io/name: traefik" <<< "$NP" && [ "$(list port <<< "$NP")" = 8080 ]'
  check "$app: NetworkPolicy không mở cho cả namespace" '[ -n "$NP" ] && ! grep -q "Selector: {}" <<< "$NP"'
  check "$app: không cho đi ra đâu" 'grep -q "^    - Egress$" <<< "$NP" && ! grep -q "egress:" <<< "$NP"'
  check "$app: PDB cho nghỉ tối đa 1 bản" '[ "$(list maxUnavailable <<< "$PDB")" = 1 ]'
done
exit $fail
