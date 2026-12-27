# Ngữ cảnh do build-image.sh dựng, không build thẳng từ gốc repo. Chỉ COPY, nên đóng được image arm64 trên máy amd64.
FROM nginxinc/nginx-unprivileged:1.30.6-alpine-slim@sha256:5d8bb9437d74a600ec5dbf90c035451c724dc33eac8d3a71078f6f8612c345f6
LABEL org.opencontainers.image.source=https://github.com/DungTran1504/cinema-fe
COPY nginx/ /etc/nginx/
COPY html/ /srv/web/
