/** Bỏ khoảng trắng thừa. */
export const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');

/** Dạng để so trùng tên: không phân biệt hoa thường, có phân biệt dấu. */
export const nameKey = (s: string) => tidy(s).normalize('NFC').toLocaleLowerCase('vi');
