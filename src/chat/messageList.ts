// Danh sach tin cua 1 hoi thoai: gop tin, xep thu tu, chia dong. Khong dinh toi giao dien.
import { dmy, hm, sameDay } from '../format';
import type { Message } from '../types';
import { mediaOf } from './media';

export const PAGE = 50; // so tin tai moi lan

// ---------- Thu tu ----------
// Dang gui thi luon o cuoi; gui xong giu nguyen cho dang dung (at), con lai theo gio Zalo
const place = (m: Message) => (m.state === 'sending' ? Infinity : m.at ?? m.ts);
export const inOrder = (list: Message[]) => list.sort((a, b) => { const x = place(a); const y = place(b); return x === y ? 0 : x < y ? -1 : 1; });

// Cho dung ngay sau tin gan nhat (khong tinh tin dang gui) phia truoc vi tri i
export function placeAfter(list: Message[], i: number): number {
  for (let k = i - 1; k >= 0; k--) if (list[k].state !== 'sending') return place(list[k]) + 0.001;
  return list[i]?.ts ?? Date.now();
}

// ---------- Ghep tin that voi bong bong vua gui tu app ----------
const SKEW = 10 * 60 * 1000; // dong ho dien thoai co the lech gio Zalo; xa hon thi la tin khac trung noi dung
const plain = (s: string | null) => (s || '').replace(/\s+/g, ' ').trim();
// Anh / video / file gui len co the ve voi loai khac nhau (vd. .mp4 ve thanh file) -> tinh chung 1 nhom
const groupOf = (kind: string | null) => (!kind ? 'text' : kind === 'sticker' || kind === 'voice' ? kind : 'file');

// Dong nao trong list la ban tam cua tin that m: dung id may chu da bao; chua co id thi cung nhom + cung noi dung,
// uu tien tin chua bi loi roi toi dung loai. Khong co -> -1
function localOf(list: Message[], m: Message): number {
  const byId = list.findIndex((t) => t.state && t.sentId === m.id);
  if (byId >= 0) return byId;
  const kind = mediaOf(m).kind; const group = groupOf(kind);
  let best = -1; let top = -1;
  list.forEach((t, i) => {
    if (!t.state || t.sentId || m.ts < t.ts - SKEW || (t.state !== 'sending' && m.ts > t.ts + SKEW)) return;
    const k = mediaOf(t).kind;
    if (groupOf(k) !== group || (group === 'text' && plain(t.content) !== plain(m.content))) return;
    const score = (t.state !== 'failed' ? 2 : 0) + (k === kind ? 1 : 0);
    if (score > top) { top = score; best = i; }
  });
  return best;
}

// Them cac tin that vao list (sua tai cho). Tin nao la ban that cua 1 bong bong thi thay dung bong bong do, giu cho dung
function put(list: Message[], fresh: Message[]): Message[] {
  const waiting = list.some((m) => m.state);
  for (const m of fresh) {
    const i = waiting && m.is_self ? localOf(list, m) : -1;
    if (i < 0) list.push(m); else list[i] = { ...m, localId: list[i].localId, at: placeAfter(list, i) };
  }
  return inOrder(list);
}

export function addMessages(prev: Message[], more: Message[]): Message[] {
  const ids = new Set(prev.map((m) => m.id));
  const fresh = more.filter((m) => !ids.has(m.id));
  return fresh.length ? put([...prev], fresh) : prev;
}

export const patchMessage = (prev: Message[], id: string, change: Partial<Message>): Message[] =>
  (prev.some((m) => m.id === id) ? prev.map((m) => (m.id === id ? { ...m, ...change } : m)) : prev);

// Tin khong doi thi giu doi tuong cu -> dong do khong phai ve lai
function keepSame(old: Message | undefined, m: Message): Message {
  if (!old) return m;
  const next = old.localId ? { ...m, localId: old.localId } : m;
  return JSON.stringify(old) === JSON.stringify(next) ? old : next;
}

// latest = `limit` tin moi nhat vua tai lai. Khong thay ca danh sach (mat phan cu da cuon len doc) ma:
// - trong khoang vua tai thi theo may chu (tin da xoa bien mat), cong cac tin vua toi trong luc cho (isNew) va tin dang gui
// - bong bong da gui xong tu lau ma may chu khong co thi bo (khong nhan ra ban that cua no)
// - phan cu hon giu lai, tru khi giua 2 phan co the con thieu tin (lau khong mo, co hon `limit` tin moi)
// loose: tin toi luc chua biet phia truoc no co thieu khong -> khong duoc tinh la cho noi giua 2 phan
export function mergeLatest(prev: Message[], latest: Message[], limit: number, isNew: (id: string) => boolean, loose: Set<string>): Message[] {
  const old = new Map(prev.map((m) => [m.id, m]));
  const ids = new Set(latest.map((m) => m.id));
  const linked = latest.length >= limit && latest.some((m) => old.has(m.id) && !loose.has(m.id));
  const stale = (m: Message) => m.state === 'sent' && Date.now() - m.ts > 60000;
  const kept = prev.filter((m) => !ids.has(m.id) && (m.state ? !stale(m) : isNew(m.id) || (linked && m.ts <= latest[0].ts)));
  const known = latest.filter((m) => old.has(m.id)).map((m) => keepSame(old.get(m.id), m));
  const next = put(inOrder([...kept, ...known]), latest.filter((m) => !old.has(m.id)));
  return next.length === prev.length && next.every((m, i) => m === prev[i]) ? prev : next;
}

// ---------- Chia dong ----------
// stamp: moc thoi gian hien tren dong. last: het 1 cum tin -> hien gio + nut tim nhu Zalo
export type Row =
  | { type: 'msg'; id: string; ts: number; stamp: string | null; showSender: boolean; message: Message; last: boolean }
  | { type: 'album'; id: string; ts: number; stamp: string | null; showSender: boolean; items: Message[] };

export const rowMessages = (r: Row): Message[] => (r.type === 'msg' ? [r.message] : r.items);
export const rowKey = (m: Message) => m.localId ?? m.id;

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

// Tin cua minh thi bo qua sender_id: Zalo luc ghi '0', luc ghi id that
const sameSender = (a: Message, b: Message) => a.is_self === b.is_self && (a.is_self || a.sender_id === b.sender_id);

// Gom anh gui lien tiep (cung nguoi, cach nhau < 2 phut) thanh album
function group(messages: Message[]): Message[][] {
  const out: Message[][] = [];
  for (const m of messages) {
    const cur = out[out.length - 1]; const prev = cur?.[cur.length - 1];
    if (prev && isPhoto(m) && isPhoto(prev) && sameSender(prev, m) && Math.abs(m.ts - prev.ts) < 120000) cur.push(m);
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
    if (g.length > 1) row = { type: 'album', id: `alb-${rowKey(m)}`, ts: m.ts, stamp, showSender: isGroup && !m.is_self, items: g };
    else {
      const before = single(i - 1); const after = single(i + 1);
      row = {
        type: 'msg', id: rowKey(m), ts: m.ts, stamp, message: m,
        showSender: isGroup && !m.is_self && (!before || before.sender_id !== m.sender_id || newStamp[i]),
        last: !after || newStamp[i + 1] || !sameSender(after, m),
      };
    }
    const o = old.get(row.id);
    return o && sameRow(o, row) ? o : row;
  });
}
