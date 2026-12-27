# CLAUDE.md

Frontend của hệ thống đặt vé xem phim đa rạp: workspace Angular 21 gồm 3 app và 5 thư viện dùng chung. Backend nằm ở repo `cinema-be` (Spring Boot); hạ tầng ở `cinema-infra`.

- Bản thiết kế FE (đã duyệt 17/12/2026): `../cinema-be/docs/superpowers/specs/2026-12-17-cinema-fe-design.md`
- Kế hoạch từng bước: `../cinema-be/docs/superpowers/plans/2026-12-17-cinema-fe-*.md`
- Tiến độ màn hình: `PROGRESS.md` (tích sau mỗi màn, ghi chênh lệch còn lại so với ảnh)

## Lệnh thường dùng

Node **20.19.0** (`.nvmrc`). Luôn gọi CLI bằng `npx ng` (bản trong `node_modules`), **không** dùng `ng` toàn cục.

| Việc | Lệnh |
|---|---|
| Chạy booking-web (cổng 4200) | `npm run start:booking` |
| Chạy cinema-admin (cổng 4201) | `npm run start:admin` |
| Chạy platform-admin (cổng 4202) | `npm run start:platform` |
| Test (Vitest) | `npm test` |
| Test ở múi giờ khác (kiểm giờ Việt Nam) | `npm run test:tz` |
| Lint | `npm run lint` |
| Build 3 app | `npm run build` |
| Nạp dữ liệu mẫu (2 rạp, 3 cụm, 5 phim, suất 7 ngày, nhân viên) vào backend local, chạy lại được | `npm run seed:dev` |

- booking-web **phải** chạy cổng 4200: backend chỉ nhận `returnUrl` trỏ về `http://localhost:4200/` hoặc `http://{slug}.localhost:4200/`.
- Mở trang của một rạp bằng tên miền con: `http://may-xanh.localhost:4200` (trình duyệt tự hiểu `*.localhost` là máy mình).
- cinema-admin (`http://localhost:4201`): rạp lấy theo tài khoản, không theo tên miền con. Đăng nhập (`/dang-nhap`) xong vào màn theo vai trò: chủ rạp và quản lý cụm vào `/tong-quan`, thu ngân vào `/quay`, soát vé vào `/soat-ve`.

  | Route | Vai trò | Ghi chú |
  |---|---|---|
  | `/tong-quan` | chủ rạp, quản lý cụm | trong khung quản trị, tự hỏi lại mỗi 15 giây |
  | `/lich-chieu` | chủ rạp, quản lý cụm | trong khung; `?ngay=YYYY-MM-DD`, bỏ trống là hôm nay theo giờ VN |
  | `/phim`, `/phim/moi`, `/phim/:id` | chủ rạp, quản lý cụm | trong khung; phim dùng chung cho mọi cụm |
  | `/cum-rap` | chủ rạp, quản lý cụm | trong khung; chỉ chủ rạp thêm được cụm |
  | `/cum-rap/phong/:roomId`, `/cum-rap/:cinemaId/phong-moi` | chủ rạp, quản lý cụm | Trình vẽ sơ đồ ghế, trong khung |
  | `/bang-gia` | chủ rạp, quản lý cụm | trong khung; giá chỉ áp cho suất tạo sau khi lưu |
  | `/don-hang` | chủ rạp, quản lý cụm, thu ngân | trong khung; bộ lọc nằm ở địa chỉ (`ngay`, `suat`, `kenh`, `tt`, `tim`, `trang`), `?don=<id>` mở ngăn kéo |
  | `/nhan-vien`, `/cai-dat` | chủ rạp | trong khung |
  | `/doi-mat-khau` | mọi người đã đăng nhập | toàn màn; `?tiep=` là nơi về sau khi đổi |
  | `/quay` | chủ rạp, quản lý cụm, thu ngân | toàn màn; `?suat=<id suất>` |
  | `/soat-ve` | chủ rạp, quản lý cụm, soát vé | toàn màn |

  - Màn mới trong khung: thêm route con ở `app.routes.ts` kèm `data.roles`, một dòng ở `shell/nav.ts`; tải dữ liệu bằng `LiveData` (`@cinema/staff`).
  - Trang có form: gọi `UnsavedChanges.track(dirty, destroyRef)` (`@cinema/staff`) trong constructor và thêm `canDeactivate: [unsavedGuard]` ở route. Lưu xong phải đưa `dirty` về `false` trước khi chuyển trang.
  - Tài khoản mẫu: `chu-rap@`, `quan-ly@`, `thu-ngan@`, `soat-ve@` + `may-xanh.example.com` hoặc `hai-dang.example.com`; mật khẩu là `SEED_STAFF_PASSWORD` trong `scripts/seed-dev.example.env`. Sai 5 lần trong 15 phút thì bị khoá.
  - Mật khẩu tạm: tạo nhân viên hoặc `Cấp lại` thì server trả mật khẩu tạm đúng một lần, hiệu lực 48 giờ. Người dùng nó có `roles` rỗng và `mustChangePassword`, mở màn nào cũng về `/doi-mat-khau`. Không lưu mật khẩu này vào storage, địa chỉ, log.
  - Hủy vé hoàn tiền: đơn đang hoàn là `REFUND_PENDING`, xong là `REFUNDED`. Đơn không giữ được ghế cũng ra `REFUNDED` nhưng `paidAt` trống. Chỉ dặn trả tiền mặt khi server xác nhận chính lần gửi này đã hủy đơn.
  - Quầy: lần thu tiền chưa rõ kết quả nằm ở `sessionStorage` (`shared/saved-hold.ts`); đang chưa rõ thì không bao giờ nhả ghế.
  - In vé: thu tiền xong tự mở hộp thoại in, khổ giấy 80 mm do trang tự đặt. Chạy Chrome với `--kiosk-printing` để in thẳng, không hỏi.
  - Camera ở `/soat-ve` chỉ mở được trên `localhost` hoặc HTTPS; không có camera thì bấm `Nhập mã tay`.
- platform-admin (`http://localhost:4202`): chỉ tài khoản không thuộc rạp nào (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` trong `scripts/seed-dev.example.env`). Route `/rap` (`?tim=` là chữ ở ô tìm trên khung), `/rap/moi`, `/rap/:id`; `platformGuard` đặt một lần ở khung.
  - `PlatformData` (khung cung cấp, trang con `inject`) giữ một lượt hỏi `overview` 60 giây cho cả app: danh sách dùng `live`, chỗ nói về "lúc này" dùng `fresh()`. Trang lỗi dùng `platformFailure` thay cho `loadFailure`, vì câu 403 của lib viết cho nhân viên rạp.
  - Số trong `overview`: `null` là dịch vụ không trả lời (hiện `—`), khác với `0`. Ô màu mang chữ viết tắt của rạp dùng `app-tenant-mark` (`shared/tenant-mark.ts`): tên, màu do rạp đặt nên có thể là bất cứ gì.
  - Mật khẩu tạm của chủ rạp chỉ có trong lời trả lời lúc tạo rạp. Mất lời đó, hoặc rời trang trước khi thấy, thì mở `/rap/:id?cap-lai=1`: trang chi tiết mời cấp lại. `app-temp-password` nhận `to` là người nhận (mặc định `nhân viên`).
  - Khóa bí mật của merchant và mật khẩu tạm chỉ nằm trong `state` của `app-merchant-card`, `app-owner-list` (`linkedSignal` theo rạp và người đang đăng nhập, nên đổi một trong hai là mất). Không đưa vào thông báo, địa chỉ, storage, log.
- Rạp bị khóa: mọi lời gọi ghi trả 409 `TENANT_LOCKED`. `cinema-admin`: `locked.interceptor.ts` báo `RapStore.noticeLock()` nên trang không tự xử lý, chỉ hiện câu của server; dải `app-locked-banner` nằm ở khung, `/quay` tự đặt, `/soat-ve` không có vì vẫn soát được. Đơn đang chờ và giỏ thu ngân có từ trước vẫn trả được: không khóa nút thu tiền. `booking-web`: `TenantStore` coi như tạm ngưng bán online nhưng không mời ra quầy.
- `proxy.conf.json` chuyển `/api/v1/core` → 18081, `/api/v1/booking` → 18082, `/ws` → 18083 (Docker Compose của `cinema-be`). Mở Docker Desktop phải hỏi người dùng trước.
- Bật backend: trong `../cinema-be` chạy `export JAVA_HOME=$(/usr/libexec/java_home -v 21) && ./mvnw -q -DskipTests package jib:dockerBuild && docker compose --profile apps up -d`, chờ `curl -s localhost:1808{1,2,3}/actuator/health/readiness` đều `UP`, rồi `npm run seed:dev`. Mật khẩu dev ở `scripts/seed-dev.example.env`.

## Kiểm trên trình duyệt

Playwright MCP hay không kết nối được; viết script Node ngoài repo dùng `playwright-core` (`~/Library/Caches/ms-playwright-go/1.57.0/package`, không thêm vào `package.json`):

- `chromium.launch({ channel: 'chrome', headless: true })`, mỗi vai trò một `browser.newContext()` (phiên đăng nhập tách nhau, không để lại hồ sơ Chrome).
- Mật khẩu đọc từ `scripts/seed-dev.example.env`, không in ra log hay ảnh.
- Mất mạng: `context.setOffline(true)`; mất phản hồi sau khi server đã làm: `page.route(url, async (r) => { await r.fetch(); await r.abort(); })`; múi giờ khác: `timezoneId`.
- Test (JIT) không bắt được lỗi template khi build: chạy thêm `npx ng build <app> --configuration development`.

## Cấu trúc

| Thư mục | Vai trò |
|---|---|
| `projects/booking-web` | Trang bán vé cho khách (nền tối) |
| `projects/cinema-admin` | Quản trị rạp, Bán tại quầy, Soát vé (nền sáng) |
| `projects/platform-admin` | Quản trị nền tảng (nền sáng, màu tím) |
| `projects/ui` → `@cinema/ui` | Hệ thống thiết kế: style toàn cục (`styles/`), component `cb-*`, `brand.ts`, pipe |
| `projects/seat-map` → `@cinema/seat-map` | Sơ đồ ghế (khách, thu ngân, trình vẽ) |
| `projects/api-client` → `@cinema/api-client` | Gọi API backend |
| `projects/realtime` → `@cinema/realtime` | WebSocket sơ đồ ghế |
| `projects/staff` → `@cinema/staff` | Dùng chung cho hai trang quản trị: phiên, Đăng nhập, Đổi mật khẩu, tự làm mới, thay đổi chưa lưu, mật khẩu tạm; style `styles/admin.css` |
| `docs/design/` | Bộ bàn giao thiết kế (nguồn sự thật về giao diện) |

Thư viện dùng **dạng mã nguồn** qua `paths` trong `tsconfig.json`, không build bằng ng-packagr.

`@cinema/staff`:
- App khai phần riêng qua `STAFF_APP` (khóa storage, tài khoản nào bị từ chối, nơi vào sau đăng nhập, chữ ở màn Đăng nhập): `cinema-admin` ở `core/cinema-app.ts`, `platform-admin` ở `core/platform-app.ts`. Lib không import ngược từ app.
- Route dùng `loadLoginPage`, `loadPasswordPage`. Không viết `import('@cinema/staff')`: cả thư viện sẽ vào gói đầu (thêm khoảng 37 kB).
- `session.user()` là object mới sau mỗi lần phiên tự làm mới (15 phút), dù vẫn là một người. `linkedSignal`, `effect` theo người đăng nhập phải đọc `id` qua `computed()`, nếu không hộp đang mở sẽ tự mất.
- Dữ liệu dựng phiên cho spec ở `@cinema/staff/testing`. Spec không phải khai `STAFF_APP`: `src/test-providers.ts` của project khai sẵn (`providersFile` trong `angular.json`).

## Triển khai

Chart `deploy/helm/cinema-web` dùng chung cho ba app, values ở `deploy/values/`.

- CI: PR kiểm script, chart, image; push `main` đẩy `ghcr.io/dungtran1504/cinema-fe-<app>:<12 ký tự SHA>` cho cả ba app.
- Cụm: Actions → `deploy` → Run workflow, chọn `gcp` hoặc `k3d`, tick app; `tag` trống là bản mới nhất, điền tag cũ là quay về. Chạy trên runner tự host nhãn `cinema-<env>`.
- Repo công khai: workflow chạy trên runner tự host chỉ được `workflow_dispatch`.
- Máy mình (k3d): `deploy/dev-deploy.sh`; nạp rạp mẫu `deploy/seed-cluster.sh k3d`; kiểm qua ingress `deploy/smoke-web.sh http cinema.localhost:8088 may-xanh`.
- Sửa script, chart, workflow: chạy `scripts/ci/test-workflow.sh`, `scripts/ci/*.test.sh`, `deploy/test-*.sh` (render: `ENV=k3d` và `ENV=gcp`), `actionlint`.

## Quy trình git

- Nhánh + PR, base luôn `main`, không mở PR chồng. Claude tự commit, push nhánh, mở PR; **chỉ merge khi người dùng nói "duyệt" hoặc "merge"**.
- Push: `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push -u origin <nhánh>`.
- Commit message tiếng Việt, kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Mô tả PR kết thúc bằng `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Comment trong code: tiếng Việt, ít và ngắn (1–2 dòng), chỉ khi lý do không tự đọc ra. TDD: test đỏ trước rồi mới viết code.

## Giao diện — theo bộ bàn giao thiết kế

Nguồn sự thật về giao diện: `docs/design/` (bàn giao từ Claude Design, 16/12/2026). Đọc `docs/design/README.md` trước khi làm màn mới.

**Quy tắc**
- Màu, chữ, khoảng cách, bo góc, đổ bóng, thời lượng hiệu ứng: **chỉ dùng biến CSS** trong `docs/design/tokens/tokens.css` (`var(--surface)`, `var(--space-4)`, `var(--duration-seat)`…). Không viết mã màu hay px rời rạc cho những thứ đã có token.
- Theme bằng `data-theme` (`dark` cho booking-web, `light` cho quản trị). Màu từng rạp: `applyBrand(color)` khi tải cấu hình rạp, không hardcode màu thương hiệu.
- Component dùng chung nằm trong lib `ui` và lib `seat-map`, selector `cb-*`, giữ DOM + class `cb-*` như `docs/design/reference/react/*.jsx`, CSS từ `reference/react/bundle.css`. Không nhúng React.
- Mỗi màn có ảnh và nguồn trong `docs/design/screens/` (xem `SCREENS.md`); làm xong phải so với ảnh ở đúng kích thước khung (điện thoại 390×844, máy tính 1440×900, quầy 1366×768 và 1920×1080).
- Hành vi realtime, đếm ngược, phóng sơ đồ ghế, quầy, soát vé: theo `docs/design/INTERACTIONS.md`.
- Tiếng Việt, xưng “bạn”; tiền `75.000 ₫`, giờ `19:30`, ngày `T7 · 12/12`. Dùng pipe `vnd`, `duration`, `dayLabel`, `clock`.
- Truy cập: điều khiển thật (`button`, `a`, `input` + `label`), focus thấy rõ (`--focus-ring`), vùng chạm ≥ 44px trên điện thoại, không phân biệt trạng thái chỉ bằng màu, tôn trọng `prefers-reduced-motion`.
- Cập nhật `PROGRESS.md` sau mỗi màn: đã làm gì, còn lệch gì so với ảnh, vì sao.
