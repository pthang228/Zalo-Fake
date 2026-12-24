// Danh sach hoi thoai cua Zalo dang chon: 1 ban dung chung cho tab Tin nhan va so chua doc o thanh tab.
// Truoc day moi tin moi thi ca 2 noi deu tai lai 200 hoi thoai; gio may chu gui kem dong hoi thoai vua doi nen chi sua 1 dong.
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ApiClient } from '../api/client';
import type { Thread, WsEvent } from '../types';

// failed: lan tai dau tien khong duoc (chua co gi de hien)
interface ThreadList { threads: Thread[]; cloud: Thread | null; loaded: boolean; failed?: boolean }
interface Source { api: ApiClient; id: string }

const EMPTY: ThreadList = { threads: [], cloud: null, loaded: false };
const LIMIT = 200; // bang so dong may chu tra ve
const KEEP = 40;   // so dong luu tren may: mo app la thay ngay, khong cho mang
const KEY = 'zf:threads:';

let source: Source | null = null;
let state = EMPTY;
const cache = new Map<string, ThreadList>(); // doi qua lai giua cac Zalo thi hien ngay ban vua xem
const listeners = new Set<() => void>();

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getThreads = () => state;
const unreadTotal = () => state.threads.reduce((s, t) => s + (t.unread || 0), 0);
const cloudThread = () => state.cloud;
export const useThreads = () => useSyncExternalStore(subscribe, getThreads, getThreads);
export const useUnreadTotal = () => useSyncExternalStore(subscribe, unreadTotal, unreadTotal);
export const useCloudThread = () => useSyncExternalStore(subscribe, cloudThread, cloudThread);

function set(next: ThreadList) {
  state = next;
  if (source) cache.set(source.id, next);
  listeners.forEach((l) => l());
  if (next.loaded) saveSoon();
}

// ---------- Luu / doc lai tren may ----------
let saveTimer: any = null;
function saveSoon() {
  saveTimer ??= setTimeout(() => {
    saveTimer = null;
    if (!source || !state.loaded) return;
    AsyncStorage.setItem(KEY + source.id, JSON.stringify({ threads: state.threads.slice(0, KEEP), cloud: state.cloud })).catch(() => {});
  }, 5000);
}

async function restore(mine: Source) {
  try {
    const raw = await AsyncStorage.getItem(KEY + mine.id);
    if (raw && mine === source && !state.loaded) set({ ...JSON.parse(raw), loaded: true });
  } catch { /* */ }
}

// Dang xuat / mat quyen: xoa ca ban luu tren may
export async function forgetThreads() {
  source = null; cache.clear(); set(EMPTY);
  try { await AsyncStorage.multiRemove((await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(KEY))); } catch { /* */ }
}

// ---------- Tai tu may chu ----------
export function setThreadSource(api: ApiClient | null, id: string | null) {
  if (source?.api === api && source?.id === id) return;
  source = api && id ? { api, id } : null;
  set((id && cache.get(id)) || EMPTY);
  if (!source) return;
  if (!state.loaded) restore(source);
  reloadThreads();
}

const same = (a: Thread, b: Thread) => a.last_ts === b.last_ts && a.unread === b.unread && a.last_message === b.last_message
  && a.name === b.name && a.avatar === b.avatar && a.type === b.type;

// Dong nao khong doi thi giu nguyen doi tuong cu -> dong do khong phai ve lai
function apply(r: { threads: Thread[]; cloud: Thread | null }) {
  const old = new Map(state.threads.map((t) => [t.id, t]));
  const threads = r.threads.map((t) => { const o = old.get(t.id); return o && same(o, t) ? o : t; });
  const cloud = r.cloud && state.cloud && r.cloud.id === state.cloud.id && same(state.cloud, r.cloud) ? state.cloud : r.cloud;
  const unchanged = state.loaded && cloud === state.cloud && threads.length === state.threads.length && threads.every((t, i) => t === state.threads[i]);
  if (!unchanged) set({ threads, cloud, loaded: true });
}

let inflight: { source: Source; promise: Promise<void> } | null = null;
let again = false; // co thay doi trong luc dang tai -> ket qua sap ve co the da cu, phai hoi lai

export function reloadThreads(): Promise<void> {
  if (!source) return Promise.resolve();
  if (inflight?.source === source) return inflight.promise;
  const mine = source;
  const promise = (async () => {
    try {
      for (let i = 0; i < 3; i++) {
        again = false;
        const r = await mine.api.listThreads(mine.id);
        if (mine !== source) return;
        if (!again || !state.loaded || i === 2) apply(r);
        if (!again) return;
      }
    } catch { // mat mang: giu danh sach dang co, noi lai duoc thi tu tai
      if (mine === source && !state.loaded) set({ ...state, failed: true });
    } finally {
      if (inflight?.source === mine) inflight = null;
    }
  })();
  inflight = { source: mine, promise };
  return promise;
}

const reloadChanged = () => { again = true; return reloadThreads(); };
let soon: any = null;
function reloadSoon() {
  soon ??= setTimeout(() => { soon = null; reloadChanged(); }, 400);
}

// ---------- Sua tai cho theo su kien ----------
function put(t: Thread) {
  again = true;
  const threads = state.threads.filter((x) => x.id !== t.id);
  const at = threads.findIndex((x) => x.last_ts <= t.last_ts);
  threads.splice(at < 0 ? threads.length : at, 0, t);
  set({ threads: threads.slice(0, LIMIT), cloud: state.cloud?.id === t.id ? t : state.cloud, loaded: true });
}

export function markThreadsRead(ids: string[] | null) { // null = tat ca
  const hit = (t: Thread) => t.unread > 0 && (!ids || ids.includes(t.id));
  if (!state.threads.some(hit)) return;
  again = true;
  const read = (t: Thread) => (hit(t) ? { ...t, unread: 0 } : t);
  set({ ...state, threads: state.threads.map(read), cloud: state.cloud && read(state.cloud) });
}

export function onThreadEvent(ev: WsEvent) {
  if (ev.type === 'connected') { reloadChanged(); return; } // vua noi lai: co the da lo su kien
  if (!source || !('accountId' in ev) || ev.accountId !== source.id) return;
  switch (ev.type) {
    case 'message':
      if (ev.thread && state.loaded) put(ev.thread); else reloadSoon();
      break;
    case 'thread_read': markThreadsRead(ev.threadIds); break;
    case 'history_message': case 'history_synced': case 'contacts_synced': case 'deleted': reloadSoon(); break;
  }
}
