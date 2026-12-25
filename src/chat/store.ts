// Tin cua cac hoi thoai: 1 ban dung chung cho ca app, giu ca tren may.
// - Mo chat la thay ngay o lan ve dau tien; may chu tra loi thi gop vao.
// - Hoi thoai khong mo van nhan tin moi, va cac hoi thoai dau danh sach duoc tai san -> mo ra khong phai cho.
import { useCallback, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { Image } from 'expo-image';
import type { ApiClient } from '../api/client';
import type { Message, Thread, WsEvent } from '../types';
import { clearDisk, pruneDisk, readDisk, sweepPicked, writeDisk } from '../state/disk';
import { mediaOf } from './media';
import { addMessages, inOrder, mergeLatest, PAGE, patchMessage, placeAfter } from './messageList';

const KEEP = 40;      // so tin giu cho moi hoi thoai khi khong mo (vai man hinh)
const IN_MEMORY = 60; // so hoi thoai giu trong bo nho
const ON_DISK = 150;  // so hoi thoai giu tren may
const AHEAD = 20;     // so hoi thoai dau danh sach luon duoc tai san

export interface Chat { messages: Message[]; seenTs: number; deliveredTs: number }
interface Entry {
  key: string;
  chat: Chat;
  live: boolean;                // du tin tu luc noi may chu toi gio -> tin moi chi can noi vao cuoi
  noMore: boolean;              // da het tin cu
  busy: boolean;                // dang tai tin cu
  shown: number;                // luc hoi cua lan tai moi nhat da ve
  arrived: Map<string, number>; // tin toi qua WebSocket -> luc toi
  loose: Set<string>;           // tin toi luc chua `live`: phia truoc co the con thieu tin
}

export const keyOf = (accId: string, threadId: string) => `${accId}:${threadId}`;
const entries = new Map<string, Entry>(); // cuoi = vua dung
const watchers = new Map<string, Set<() => void>>();
const dirty = new Set<Entry>(); // chua ghi xuong may
let session = 0; // dang xuat thi tang: cau tra loi con dang do cua phien cu khong duoc ghi lai xuong may
const fileOf = (key: string) => `chat-${key.replace(':', '-')}.json`;

// ---------- Doc ----------
function add(key: string, chat: Chat): Entry {
  const e: Entry = { key, chat, live: false, noMore: false, busy: false, shown: 0, arrived: new Map(), loose: new Set() };
  entries.set(key, e);
  for (const [k, old] of entries) { // qua nhieu -> bo cai lau khong dung nhat (van con tren may)
    if (entries.size <= IN_MEMORY) break;
    if (watchers.has(k) || old === e) continue;
    if (dirty.has(old)) save(old);
    entries.delete(k);
  }
  return e;
}

function find(key: string): Entry | undefined {
  const e = entries.get(key);
  if (e) return e;
  const saved = readDisk<Chat>(fileOf(key));
  if (!saved?.messages) return undefined;
  // App bi tat luc dang gui: khong biet da toi chua -> de la chua gui, tin that ve se tu thay vao
  const messages = saved.messages.map((m, i, all) => (m.state === 'sending' ? { ...m, state: 'failed' as const, at: placeAfter(all, i) } : m));
  return add(key, { ...saved, messages: inOrder(messages) });
}
const entry = (key: string) => find(key) ?? add(key, { messages: [], seenTs: 0, deliveredTs: 0 });

export function useChat(key: string): Chat {
  const watch = useCallback((fn: () => void) => {
    const e = entry(key);
    entries.delete(key); entries.set(key, e);
    const set = watchers.get(key) ?? new Set();
    watchers.set(key, set.add(fn));
    return () => {
      set.delete(fn);
      if (set.size) return;
      watchers.delete(key);
      if (e.chat.messages.length > KEEP) { e.chat = { ...e.chat, messages: e.chat.messages.slice(-KEEP) }; e.noMore = false; }
    };
  }, [key]);
  const get = () => entry(key).chat;
  return useSyncExternalStore(watch, get, get);
}

// ---------- Ghi ----------
let saveTimer: any = null;
function save(e: Entry) {
  dirty.delete(e);
  writeDisk(fileOf(e.key), { ...e.chat, messages: e.chat.messages.filter((m) => !e.loose.has(m.id)).slice(-KEEP) });
}
// Moi nhip 1 hoi thoai: 20 cai cung luc thi app khung lai
function saveSoon(ms = 1500) {
  saveTimer ??= setTimeout(() => {
    saveTimer = null;
    const [e] = dirty;
    if (e) save(e);
    if (dirty.size) saveSoon(40);
  }, ms);
}
AppState.addEventListener('change', (st) => { if (st !== 'active') [...dirty].forEach(save); });

function put(e: Entry, change: Partial<Chat>) {
  if ((Object.keys(change) as (keyof Chat)[]).every((k) => change[k] === e.chat[k])) return;
  e.chat = { ...e.chat, ...change };
  dirty.add(e); saveSoon();
  watchers.get(e.key)?.forEach((fn) => fn());
}

export function forgetChats() {
  session++; top = null; seenRows = [];
  entries.clear(); dirty.clear(); clearDisk();
}

// Khong con duoc giao Zalo nao thi xoa tin + danh ba cua Zalo do tren may (chat-<Zalo>-<hoi thoai>.json, contacts-<Zalo>.json)
export function keepAccounts(ids: string[]) {
  for (const [k, e] of entries) if (!ids.includes(k.split(':')[0]) && !watchers.has(k)) { entries.delete(k); dirty.delete(e); }
  pruneDisk((name) => /^(chat|contacts)-/.test(name) && !ids.includes(name.split(/[-.]/)[1]));
}

// ---------- Tai tu may chu ----------
let links = 0; // so lan da noi may chu: noi lai giua chung thi co the da lo tin
export const linkNo = () => links;

// Tai phan moi nhat roi gop vao. false: da co ban moi hon
export async function loadChat(api: ApiClient, accId: string, threadId: string, limit = PAGE): Promise<boolean> {
  const key = keyOf(accId, threadId);
  const start = Date.now(); const link = links; const mine = session;
  entry(key); // co cho san de tin toi trong luc cho khong bi roi mat
  const r = await api.loadThread(accId, threadId, { limit });
  if (mine !== session) return false;
  const e = entry(key);
  if (start < e.shown) return false;
  e.shown = start;
  const first = e.chat.messages[0]?.id;
  // Tin toi sau luc hoi may chu thi chua co trong cau tra loi -> giu lai
  const messages = mergeLatest(e.chat.messages, r.messages, limit, (id) => (e.arrived.get(id) ?? 0) >= start, e.loose);
  if (link === links) { e.live = true; e.loose.clear(); }
  e.noMore = r.messages.length < limit || (e.noMore && messages[0]?.id === first);
  put(e, { messages, seenTs: Math.max(e.chat.seenTs, r.seenTs || 0), deliveredTs: Math.max(e.chat.deliveredTs, r.deliveredTs || 0) });
  return true;
}

// null: het tin cu / dang tai roi
export function loadOlder(api: ApiClient, accId: string, threadId: string): Promise<void> | null {
  const e = entry(keyOf(accId, threadId));
  const first = e.chat.messages[0];
  if (e.busy || e.noMore || !first || first.state) return null;
  e.busy = true;
  return api.listMessages(accId, threadId, { limit: PAGE, before: first.ts }).then((older) => {
    if (e.chat.messages[0]?.id !== first.id) return; // phan dau vua doi trong luc cho -> khong con noi lien
    if (older.length < PAGE) e.noMore = true;
    put(e, { messages: addMessages(e.chat.messages, older) });
  }).finally(() => { e.busy = false; });
}

export const clearChat = (key: string) => put(entry(key), { messages: [] });

// Tin cu tai rieng (nhay toi 1 tin tim thay)
export function addOlder(key: string, older: Message[]) {
  const e = entry(key);
  e.noMore = false;
  put(e, { messages: addMessages(e.chat.messages, older) });
}

// ---------- Su kien tu may chu ----------
export function onChatEvent(ev: WsEvent) {
  if (ev.type === 'connected') { links++; entries.forEach((e) => { e.live = false; }); return; }
  if (!('accountId' in ev)) return;
  switch (ev.type) {
    case 'message': case 'history_message': {
      const { raw, ...m } = ev.message as Message & { raw?: unknown }; // raw: ban goc cua Zalo, app khong dung
      receive(ev.accountId, m);
      break;
    }
    case 'reaction': patchAll(ev.accountId, ev.msgId, { reactions: ev.reactions }); break;
    case 'recalled': patchAll(ev.accountId, ev.msgId, { msg_type: 'recalled', content: 'Tin đã được thu hồi', attachments: null }); break;
    case 'deleted': { // Xoa tin phia minh (tu Zalo dien thoai/PC) -> go khoi man hinh nhu Zalo
      const e = find(keyOf(ev.accountId, ev.threadId));
      if (e?.chat.messages.some((m) => ev.msgIds.includes(m.id))) put(e, { messages: e.chat.messages.filter((m) => !ev.msgIds.includes(m.id)) });
      break;
    }
    case 'seen': case 'delivered': {
      const e = entries.get(keyOf(ev.accountId, ev.threadId));
      const ts = ev.ts ?? Date.now();
      if (e) put(e, ev.type === 'seen' ? { seenTs: ts } : { deliveredTs: ts });
      break;
    }
  }
}

function receive(accId: string, m: Message) {
  const key = keyOf(accId, m.thread_id);
  const e = find(key);
  if (!e) { syncSoon(); return; }
  const now = Date.now();
  for (const [id, at] of e.arrived) { if (now - at < 60000) break; e.arrived.delete(id); }
  e.arrived.set(m.id, now);
  if (!e.live) { e.loose.add(m.id); syncSoon(); } // co the da lo tin truoc no -> tai lai
  let messages = addMessages(e.chat.messages, [m]);
  if (messages.length > KEEP && !watchers.has(key)) { messages = messages.slice(-KEEP); e.noMore = false; }
  put(e, { messages });
}

export function patchAll(accId: string, msgId: string, change: Partial<Message>) {
  for (const e of entries.values()) if (e.key.startsWith(`${accId}:`)) put(e, { messages: patchMessage(e.chat.messages, msgId, change) });
}

// ---------- Tai san: hoi thoai dau danh sach + cac dong dang nhin thay ----------
// link: danh sach hoi thoai tai luc nao. Danh sach tu truoc lan noi lai thi khong dung de so duoc
let top: { api: ApiClient; accId: string; threads: () => Thread[]; link: number } | null = null;
let seenRows: string[] = [];
let syncTimer: any = null; let syncing = false; let again = false;

export function keepAhead(api: ApiClient, accId: string, threads: () => Thread[], link: number) {
  top = { api, accId, threads, link };
  syncSoon();
}
export function keepVisible(ids: string[]) { seenRows = ids; syncSoon(); }

function syncSoon(ms = 500) {
  syncTimer ??= setTimeout(() => { syncTimer = null; if (syncing) again = true; else sync(); }, ms);
}

async function sync() {
  const now = top;
  if (now?.link !== links) return;
  syncing = true;
  const list = now.threads();
  const visible = new Set(seenRows);
  const todo = [...list.filter((t) => visible.has(t.id)), ...list.slice(0, AHEAD)];
  let failed = 0;
  const work = async () => {
    for (let t = todo.shift(); t && top === now && now.link === links; t = todo.shift()) {
      await new Promise((r) => { setTimeout(r, 16); }); // nhuong cho man hinh ve
      const e = find(keyOf(now.accId, t.id));
      if (e?.live) continue;
      const last = e?.chat.messages.filter((m) => !m.state).pop();
      if (e && !e.loose.size && last?.ts === t.last_ts) { e.live = true; continue; } // tin cuoi trung voi may chu -> khong thieu gi
      try { await loadChat(now.api, now.accId, t.id, KEEP); warmImages(keyOf(now.accId, t.id)); }
      catch { if (++failed > 2) return; } // mat mang: noi lai duoc thi lam tiep
    }
  };
  await Promise.all([work(), work()]);
  syncing = false;
  if (again) { again = false; syncSoon(); }
}

// Anh cua man hinh dau tien. Anh phai nho may chu doi (/media-proxy/) thi thoi, de danh suc cho nguoi dang xem
function warmImages(key: string) {
  const urls = (entries.get(key)?.chat.messages ?? []).slice(-12).map((m) => mediaOf(m).display)
    .filter((u): u is string => !!u && /^https:/.test(u) && !u.includes('/media-proxy/')).slice(-4);
  if (urls.length) Image.prefetch(urls, 'disk').catch(() => {});
}

// Don file cu 1 lan moi lan mo app, luc da ranh
setTimeout(() => { let n = 0; pruneDisk((name) => name.startsWith('chat-') && ++n > ON_DISK); sweepPicked(); }, 30000);

// Co man chat nao dang mo hoi thoai nay khong
export const isWatched = (key: string) => watchers.has(key);

// ---------- Bong bong vua gui tu app (xem outbox.ts) ----------
export function addLocal(key: string, temps: Message[]) {
  const e = entry(key);
  const ids = new Set(temps.map((m) => m.localId));
  put(e, { messages: inOrder([...e.chat.messages.filter((m) => !m.state || !ids.has(m.localId)), ...temps]) });
}

// Cap nhat bong bong tam. Tin that da ve thay truoc do thi khong con gi de lam
function settle(key: string, localIds: string[], change: (m: Message, i: number) => Partial<Message>) {
  const e = find(key);
  if (!e?.chat.messages.some((m) => m.state && localIds.includes(m.localId!))) return;
  const real = new Set(e.chat.messages.filter((m) => !m.state).map((m) => m.id));
  const next: Message[] = [];
  for (const m of e.chat.messages) {
    const i = m.state ? localIds.indexOf(m.localId!) : -1;
    if (i < 0) { next.push(m); continue; }
    const n = { ...m, ...change(m, i) };
    if (n.sentId && real.has(n.sentId)) continue; // tin that da nam trong danh sach ma chua nhan ra nhau
    next.push({ ...n, at: placeAfter([...next, n], next.length) });
  }
  put(e, { messages: inOrder(next) });
}
export const markSent = (key: string, localIds: string[], msgIds: string[] = []) => settle(key, localIds, (_m, i) => ({ state: 'sent', sentId: msgIds[i], out: undefined, ts: Date.now() }));
export const markFailed = (key: string, localIds: string[], error: string) => settle(key, localIds, () => ({ state: 'failed', error }));
export function removeLocal(key: string, localId: string) {
  const e = entry(key);
  put(e, { messages: e.chat.messages.filter((m) => !m.state || m.localId !== localId) });
}
