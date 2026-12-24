// Danh sach tin cua 1 hoi thoai: gop tin, chia dong, nho lai hoi thoai vua mo. Khong dinh toi giao dien.
import { dmy, hm, sameDay } from '../format';
import type { Message } from '../types';

export const PAGE = 50; // so tin tai moi lan

// ---------- Nho lai hoi thoai vua mo: mo lai la thay ngay tin cu, trong luc cho may chu tra tin moi ----------
interface Snapshot { messages: Message[]; seenTs: number; deliveredTs: number }
const KEEP = 30; // so hoi thoai
const KEEP_MESSAGES = 20; // du kin 1 man hinh: mo ra ve that nhanh, phan con lai toi cung cau tra loi cua may chu
const snapshots = new Map<string, Snapshot>();
export const getSnapshot = (key: string) => snapshots.get(key);
export function saveSnapshot(key: string, s: Snapshot) {
  snapshots.delete(key); // dua len cuoi = vua dung
  snapshots.set(key, { ...s, messages: s.messages.slice(-KEEP_MESSAGES) });
  if (snapshots.size > KEEP) snapshots.delete(snapshots.keys().next().value!);
}

// ---------- Gop tin ----------
export function addMessages(prev: Message[], more: Message[]): Message[] {
  const ids = new Set(prev.map((m) => m.id));
  const fresh = more.filter((m) => !ids.has(m.id));
  return fresh.length ? [...prev, ...fresh].sort((a, b) => a.ts - b.ts) : prev;
}

export const patchMessage = (prev: Message[], id: string, change: Partial<Message>): Message[] =>
  (prev.some((m) => m.id === id) ? prev.map((m) => (m.id === id ? { ...m, ...change } : m)) : prev);

// latest = PAGE tin moi nhat vua tai lai. Khong thay ca danh sach (mat phan cu da cuon len doc) ma:
// - trong khoang vua tai thi theo may chu (tin da xoa bien mat), cong cac tin vua toi trong luc cho (isNew)
// - phan cu hon giu lai, tru khi giua 2 phan co the con thieu tin (lau khong mo, co hon PAGE tin moi)
export function mergeLatest(prev: Message[], latest: Message[], isNew: (id: string) => boolean): Message[] {
  const old = new Map(prev.map((m) => [m.id, m]));
  const ids = new Set(latest.map((m) => m.id));
  const linked = latest.length >= PAGE && latest.some((m) => old.has(m.id));
  const kept = prev.filter((m) => !ids.has(m.id) && (isNew(m.id) || (linked && m.ts <= latest[0].ts)));
  // Tin khong doi thi giu doi tuong cu -> dong do khong phai ve lai
  const fresh = latest.map((m) => { const o = old.get(m.id); return o && JSON.stringify(o) === JSON.stringify(m) ? o : m; });
  const next = [...kept, ...fresh].sort((a, b) => a.ts - b.ts);
  return next.length === prev.length && next.every((m, i) => m === prev[i]) ? prev : next;
}

// ---------- Chia dong ----------
// stamp: moc thoi gian hien tren dong. last: het 1 cum tin -> hien gio + nut tim nhu Zalo
export type Row =
  | { type: 'msg'; id: string; ts: number; stamp: string | null; showSender: boolean; message: Message; last: boolean }
  | { type: 'album'; id: string; ts: number; stamp: string | null; showSender: boolean; items: Message[] };

export const rowMessages = (r: Row): Message[] => (r.type === 'msg' ? [r.message] : r.items);

const STAMP_GAP = 20 * 60 * 1000; // cach nhau >= 20 phut (hoac khac ngay) -> hien moc moi

// "15:24 Hôm qua", "23:05 22/10/2026"
function stampLabel(ts: number) {
  const d = new Date(ts); const day = new Date();
  if (sameDay(d, day)) return `${hm(ts)} Hôm nay`;
  day.setDate(day.getDate() - 1);
  return `${hm(ts)} ${sameDay(d, day) ? 'Hôm qua' : dmy(ts)}`;
}

function isPhoto(m: Message) {
  const t = (m.msg_type || '').toLowerCase();
  return (t.includes('photo') || t.includes('image')) && !t.includes('video') && !!m.attachments;
}

// Gom anh gui lien tiep (cung nguoi, cach nhau < 2 phut) thanh album
function group(messages: Message[]): Message[][] {
  const out: Message[][] = [];
  for (const m of messages) {
    const cur = out[out.length - 1]; const prev = cur?.[cur.length - 1];
    if (prev && isPhoto(m) && isPhoto(prev) && prev.is_self === m.is_self && prev.sender_id === m.sender_id && Math.abs(m.ts - prev.ts) < 120000) cur.push(m);
    else out.push([m]);
  }
  return out;
}

const sameRow = (a: Row, b: Row) => {
  const x = rowMessages(a); const y = rowMessages(b);
  return a.stamp === b.stamp && a.showSender === b.showSender && (a.type === 'msg' && a.last) === (b.type === 'msg' && b.last)
    && x.length === y.length && x.every((m, i) => m === y[i]);
};

// prev: cac dong lan truoc. Dong nao y nhu cu thi dung lai doi tuong cu -> dong do (memo) khong phai ve lai
export function buildRows(messages: Message[], isGroup: boolean, prev: Row[]): Row[] {
  const groups = group(messages);
  const newStamp = groups.map((g, i) => {
    if (!i) return true;
    const a = groups[i - 1][0].ts; const b = g[0].ts;
    return b - a >= STAMP_GAP || !sameDay(new Date(a), new Date(b));
  });
  const old = new Map(prev.map((r) => [r.id, r]));
  return groups.map((g, i) => {
    const m = g[0];
    const stamp = newStamp[i] ? stampLabel(m.ts) : null;
    const single = (j: number) => (groups[j]?.length === 1 ? groups[j][0] : null); // tin le ke ben (album thi khong tinh)
    let row: Row;
    if (g.length > 1) row = { type: 'album', id: `alb-${m.id}`, ts: m.ts, stamp, showSender: isGroup && !m.is_self, items: g };
    else {
      const before = single(i - 1); const after = single(i + 1);
      row = {
        type: 'msg', id: m.id, ts: m.ts, stamp, message: m,
        showSender: isGroup && !m.is_self && (!before || before.sender_id !== m.sender_id || newStamp[i]),
        last: !after || newStamp[i + 1] || after.is_self !== m.is_self || after.sender_id !== m.sender_id,
      };
    }
    const o = old.get(row.id);
    return o && sameRow(o, row) ? o : row;
  });
}
