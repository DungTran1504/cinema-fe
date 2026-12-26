/** Chữ bắt đầu bằng = + - @, tab hoặc xuống dòng thêm ' để Excel không chạy như công thức; kiểu số thì để nguyên. */
function csvCell(v: string | number): string {
  const s = typeof v === 'string' && /^[=+\-@\t\r\n]/.test(v) ? `'${v}` : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** BOM để Excel đọc đúng dấu tiếng Việt. */
export function toCsvText(rows: (string | number)[][]): string {
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',') + '\r\n').join('');
}

/** Tải `text` về máy thành file `name`. */
export function saveCsv(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url));
}
