/** Màu thương hiệu gợi ý của d4-Settings. */
export const PRESETS = [
  { hex: '2f80ed', label: 'Xanh dương' },
  { hex: 'f2542d', label: 'Cam đỏ' },
  { hex: '12a594', label: 'Xanh ngọc' },
  { hex: '8e4ec6', label: 'Tím' },
  { hex: 'e5484d', label: 'Đỏ' },
  { hex: 'f5d90a', label: 'Vàng chanh' },
];

/** Địa chỉ trang bán vé, suy từ địa chỉ trang quản trị; không suy được thì chỉ ghi tên miền con. */
export function shopHost(slug: string, host: string): string {
  if (/^((admin|platform)\.)?localhost:420[12]$/.test(host)) return `${slug}.localhost:4200`;
  const domain = /^(?:admin|platform)\.(.+)$/.exec(host)?.[1];
  return domain ? `${slug}.${domain}` : slug;
}
