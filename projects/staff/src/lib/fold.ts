/** Dạng để so chữ khi tìm: bỏ dấu, chữ thường, gộp khoảng trắng. "Mùa  Hè" ⇒ "mua he" */
export const fold = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();
