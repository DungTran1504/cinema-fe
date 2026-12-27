/** Dùng ở route thay cho import('@cinema/staff'): mỗi màn một gói tải sau, không kéo cả thư viện theo. */
export const loadLoginPage = () => import('./login/login.page').then((m) => m.LoginPage);
export const loadPasswordPage = () => import('./password/password.page').then((m) => m.PasswordPage);
