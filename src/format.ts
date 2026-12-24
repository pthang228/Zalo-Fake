// Ngay gio, so tien. Tu ghep chuoi thay cho toLocaleTimeString / toLocaleDateString / toLocaleString: tren dien thoai
// moi lan goi cac ham do phai hoi he dieu hanh nen danh sach dai cuon bi giat, va ket qua doi theo ngon ngu may.
export const pad2 = (n: number) => String(n).padStart(2, '0');
export const WEEKDAY = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy']; // theo getDay()
export const sameDay = (a: Date, b: Date) =>
  a.getDate() === b.getDate() && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();

export function hm(ts: number) { // 15:04
  const d = new Date(ts);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
export function dm(ts: number) { // 24/12
  const d = new Date(ts);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
}
export const dmy = (ts: number) => `${dm(ts)}/${new Date(ts).getFullYear()}`; // 24/12/2026
export const dots = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); // 1.234.567
