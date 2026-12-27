const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/;
const RESERVED = ['admin', 'platform', 'pay', 'api', 'ws', 'www', 'grafana', 'mail'];

export const SLUG_RULE = 'Chỉ dùng chữ thường không dấu, số và dấu gạch ngang, 3–32 ký tự';
export const slugReserved = (slug: string) => `“${slug}” là tên dành riêng của hệ thống. Chọn tên khác.`;
export const slugTaken = (slug: string) => `“${slug}” đã có rạp dùng.`;

export function slugProblem(slug: string, taken: readonly string[]): string | undefined {
  if (!slug) return 'Nhập tên miền con';
  if (!SLUG.test(slug)) return SLUG_RULE;
  if (RESERVED.includes(slug)) return slugReserved(slug);
  return taken.includes(slug) ? slugTaken(slug) : undefined;
}

/** Bỏ khoảng trắng, đổi thành chữ thường. Dán cả địa chỉ trang bán vé thì chỉ lấy tên miền con; `domain` là phần sau nó, vd. ".x.vn". */
export function cleanSlug(text: string, domain: string): string {
  const slug = text.toLowerCase().replace(/\s+/g, '');
  const host = slug.replace(/^https?:\/\//, '').split(/[/?#]/)[0];
  return domain && host.endsWith(domain) ? host.slice(0, -domain.length) : slug;
}

/** Gõ tiếp vẫn có thể đúng: chưa nên báo sai. */
export const typable = (slug: string) => /^(?:[a-z0-9][a-z0-9-]{0,31})?$/.test(slug);
