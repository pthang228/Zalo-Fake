import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { AppState as RNAppState } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ApiClient } from '../api/client';
import { WsManager } from '../api/ws';
import { Account, LiveCall, Me, Settings, WsEvent } from '../types';
import * as storage from './storage';
import { forgetThreads, onThreadEvent, restoreThreads, setThreadSource } from './threads';
import { forgetChats, isWatched, keepAccounts, keyOf, onChatEvent } from '../chat/store';
import { preview } from '../format';
import { setOutboxApi } from '../chat/outbox';
import { notifyCall, notifyMessage, setupNotifications } from '../notify';
import { DEFAULT_BACKEND_URL, DEFAULT_API_TOKEN } from '../appConfig';
import { resolveBackend, withEnteredUrl } from './endpoint';

interface AppState {
  ready: boolean;                 // da load xong settings tu storage chua
  settings: Settings | null;
  api: ApiClient | null;
  wsConnected: boolean;
  accounts: Account[];
  activeAccountId: string | null;
  activeAccount: Account | null;
  incomingCall: LiveCall | null;   // cuoc goi den dang do chuong (WebRTC qua backend)
  me: Me | null;                  // nguoi dang dung app (chu he thong / admin / nhan vien)
  needsLogin: boolean;            // token het han / bi khoa -> hien man dang nhap
  isAdmin: boolean;
  canSend: (accountId?: string | null) => boolean;
  loginWithPassword: (baseUrl: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;

  configure: (settings: Settings) => Promise<void>;
  disconnect: () => Promise<void>;
  refreshAccounts: () => Promise<Account[]>;
  setActiveAccount: (id: string) => Promise<void>;
  dismissIncomingCall: () => void;
  subscribe: (fn: (ev: WsEvent) => void) => () => void;
  isMuted: (threadId: string) => boolean;
  toggleMute: (threadId: string) => Promise<void>;
}

const Ctx = createContext<AppState | null>(null);

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp phai dung trong AppProvider');
  return v;
}

// Tai lai ma du lieu y nhu cu -> giu doi tuong cu, de cac man khong phai ve lai / tai lai theo
const keep = <T,>(next: T) => (cur: T) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [activeAccountId, setActiveAccountId] = useState<string | null>(null);
  const [incomingCall, setIncomingCall] = useState<LiveCall | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);

  const apiRef = useRef<ApiClient | null>(null);
  const wsRef = useRef<WsManager | null>(null);
  const listenersRef = useRef(new Set<(ev: WsEvent) => void>());
  const [muted, setMuted] = useState<Set<string>>(new Set());
  const mutedRef = useRef<Set<string>>(new Set());
  mutedRef.current = muted; // giu ref dong bo cho handleWsEvent

  const [api, setApi] = useState<ApiClient | null>(null);

  const isMuted = useCallback((tid: string) => muted.has(tid), [muted]);
  const toggleMute = useCallback(async (tid: string) => {
    const next = new Set(mutedRef.current);
    if (next.has(tid)) next.delete(tid); else next.add(tid);
    setMuted(next);
    try { await storage.saveMuted([...next]); } catch { /* */ }
  }, []);

  const subscribe = useCallback((fn: (ev: WsEvent) => void) => {
    listenersRef.current.add(fn);
    return () => listenersRef.current.delete(fn);
  }, []);

  // Dang xuat / token het han: ve man dang nhap, khong de lai ten khach va tin nhan tren may
  const signedOut = useCallback(() => {
    apiRef.current = null; setOutboxApi(null); // cau tra loi con dang do cua phien cu ve sau se bi bo qua
    setMe(null); setAccounts([]); setNeedsLogin(true);
    storage.saveAccounts([]).catch(() => {});
    forgetThreads(); forgetChats();
  }, []);

  // Ai dang dung app: token sai / bi khoa / doi mat khau -> ve man dang nhap
  const refreshMe = useCallback(async () => {
    const api = apiRef.current; if (!api) return;
    try {
      const me = await api.me();
      if (api !== apiRef.current) return;
      setMe(keep<Me | null>(me));
      setNeedsLogin(false);
    } catch (e: any) {
      if (api === apiRef.current && /unauthorized|401/i.test(String(e?.message))) signedOut();
    }
  }, [signedOut]);

  // Loi mang -> giu danh sach cu, tra ve []
  const refreshAccounts = useCallback(async () => {
    const api = apiRef.current;
    const list = await api?.listAccounts().catch(() => null);
    if (!list || api !== apiRef.current) return [];
    setAccounts(keep(list));
    storage.saveAccounts(list).catch(() => {});
    keepAccounts(list.map((a) => a.id));
    // Neu chua chon tai khoan, chon cai online dau tien
    setActiveAccountId((cur) => {
      if (cur && list.some((a) => a.id === cur)) return cur;
      const first = list.find((a) => a.online) || list[0];
      return first ? first.id : null;
    });
    return list;
  }, []);

  // Xu ly moi su kien WebSocket o cap toan cuc (thong bao + cuoc goi den)
  const handleWsEvent = useCallback((ev: WsEvent) => {
    onChatEvent(ev); onThreadEvent(ev);
    // Chuyen tiep cho cac man hinh dang lang nghe
    listenersRef.current.forEach((l) => l(ev));

    if (ev.type === 'message' && !ev.message.is_self && !mutedRef.current.has(ev.message.thread_id)) {
      // Dang mo dung hoi thoai do thi thoi, nhu Zalo
      const reading = RNAppState.currentState === 'active' && isWatched(keyOf(ev.accountId, ev.message.thread_id));
      if (!reading) notifyMessage(ev.message.sender_name || 'Tin nhắn mới', preview(ev.message.content) || '[Đính kèm]');
    } else if (ev.type === 'call_incoming') {
      setIncomingCall(ev.call);
      notifyCall(ev.call.video ? 'Cuộc gọi video đến' : 'Cuộc gọi thoại đến', `${ev.call.peerName || 'Ai đó'} đang gọi…`);
    } else if (ev.type === 'call_state') {
      // Nguoi khac da nghe / nguoi goi cup may -> tat man do chuong
      setIncomingCall((cur) => (cur && cur.id === ev.call.id && ev.call.state !== 'ringing' ? null : cur));
    } else if (ev.type === 'account_status') {
      refreshAccounts();
      if (ev.status === 'error') {
        notifyMessage('ZaloFake — Cần đăng nhập lại', 'Một tài khoản Zalo đã hết phiên. Admin cần đăng nhập lại (Cá nhân → Đăng nhập).');
      }
    }
  }, [refreshAccounts]);

  // Mo app (hoac quay lai app / noi lai may chu) khi co nguoi dang goi: WebSocket khong phat lai
  // su kien call_incoming da qua -> hoi may chu cuoc goi dang do chuong cua tung Zalo
  const checkRinging = useCallback(async () => {
    const api = apiRef.current; if (!api) return;
    const list = await refreshAccounts();
    const calls = await Promise.all(list.map((a) => api.currentCall(a.id).catch(() => null)));
    const ringing = calls.find((c) => c && c.direction === 'incoming' && c.state === 'ringing');
    if (ringing) setIncomingCall((cur) => cur ?? ringing);
  }, [refreshAccounts]);

  const connectWs = useCallback((s: Settings) => {
    wsRef.current?.close();
    const ws = new WsManager(s.baseUrl, s.token);
    ws.onStatusChange = (c) => { setWsConnected(c); if (c) checkRinging(); };
    ws.subscribe(handleWsEvent);
    ws.connect();
    wsRef.current = ws;
  }, [handleWsEvent, checkRinging]);

  // Dung 1 bo setting: tao lai API client + WebSocket
  const settingsRef = useRef<Settings | null>(null);
  const apply = useCallback((s: Settings) => {
    settingsRef.current = s;
    setSettings(s);
    const client = new ApiClient(s.baseUrl, s.token);
    apiRef.current = client;
    setApi(client); setOutboxApi(client);
    connectWs(s);
  }, [connectWs]);

  // Chon lai Wi-Fi / tunnel (chay nen, khong chan app). Doi dia chi thi ket noi lai.
  const reResolve = useCallback(async () => {
    const cur = settingsRef.current;
    if (!cur) return;
    try {
      const next = await resolveBackend(cur);
      if (settingsRef.current !== cur) return; // vua dang nhap / dang xuat trong luc do
      await storage.saveSettings(next);
      if (next.baseUrl !== cur.baseUrl) { apply(next); refreshAccounts(); refreshMe(); }
      else { settingsRef.current = next; setSettings(keep<Settings | null>(next)); }
    } catch { /* giu nguyen */ }
  }, [apply, refreshAccounts, refreshMe]);

  const configure = useCallback(async (entered: Settings) => {
    const s = withEnteredUrl({ ...settingsRef.current, ...entered });
    await storage.saveSettings(s);
    apply(s);
    await refreshAccounts();
    await refreshMe();
  }, [apply, refreshAccounts, refreshMe]);

  // Dang nhap bang ten + mat khau (nhan vien / admin) -> luu token phien
  const loginWithPassword = useCallback(async (baseUrl: string, username: string, password: string) => {
    const r = await new ApiClient(baseUrl, '').login(username.trim(), password, 'ZaloFake iPhone');
    await configure({ ...(settingsRef.current || { baseUrl }), baseUrl, token: r.token } as Settings);
    setMe(r.me);
    setNeedsLogin(false);
  }, [configure]);

  const logout = useCallback(async () => {
    try { await apiRef.current?.logout(); } catch { /* */ }
    const cur = settingsRef.current;
    if (cur) { const s = { ...cur, token: '' }; settingsRef.current = s; setSettings(s); await storage.saveSettings(s); }
    wsRef.current?.close();
    signedOut();
  }, [signedOut]);

  // Ngat: xoa setting da luu roi ket noi lai bang mac dinh (khong ve man Setup nua)
  const disconnect = useCallback(async () => {
    await storage.clearSettings();
    apply({ baseUrl: DEFAULT_BACKEND_URL, token: DEFAULT_API_TOKEN });
    await refreshAccounts();
  }, [apply, refreshAccounts]);

  const setActiveAccount = useCallback(async (id: string) => {
    setActiveAccountId(id);
    storage.saveActiveAccount(id).catch(() => {});
  }, []);

  const dismissIncomingCall = useCallback(() => setIncomingCall(null), []);

  // Khoi tao: tu dong ket noi backend mac dinh (khong con man Setup bat buoc)
  useEffect(() => {
    let cancelled = false;
    setupNotifications().catch(() => {});
    (async () => {
      const [mutedIds, saved, active, known] = await Promise.all([
        storage.loadMuted().catch(() => []),
        storage.loadSettings().catch(() => null),
        storage.loadActiveAccount().catch(() => null),
        storage.loadAccounts().catch(() => []),
        restoreThreads(),
        // Font icon nap cung luc de icon hien cung man hinh, khong nhay vao sau. Cham thi khong cho
        Promise.race([Ionicons.loadFont().catch(() => {}), new Promise<void>((r) => { setTimeout(r, 700); })]),
      ]);
      if (cancelled) return;
      setMuted(new Set(mutedIds));
      setAccounts(known); // danh sach lan truoc, may chu tra loi thi thay
      if (active) setActiveAccountId(active);
      // Dung setting da luu, neu chua co thi dung mac dinh nhung san trong code
      const s: Settings = saved || { baseUrl: DEFAULT_BACKEND_URL, token: DEFAULT_API_TOKEN };
      apply(s);
      setThreadSource(apiRef.current, active);
      // Khong cho backend tra loi moi vao app: backend chet thi fetch treo ~1 phut
      refreshAccounts();
      if (!s.token) setNeedsLogin(true); else refreshMe();
      setReady(true);
      reResolve(); // chay nen: o nha -> Wi-Fi, ra ngoai -> tunnel
    })();
    return () => { cancelled = true; wsRef.current?.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Quay lai app (co the da doi mang) -> noi lai ngay, chon lai dia chi.
  // Nam nen qua 5 giay: hoi tin moi luon trong luc dang noi lai, khong cho noi xong moi hoi
  useEffect(() => {
    let left = 0;
    const sub = RNAppState.addEventListener('change', (st) => {
      if (st === 'background') left = Date.now();
      if (st !== 'active') return;
      const stale = left > 0 && Date.now() - left > 5000;
      left = 0;
      wsRef.current?.wake(stale);
      if (stale && apiRef.current) handleWsEvent({ type: 'connected', ts: Date.now() });
      reResolve(); checkRinging();
    });
    return () => sub.remove();
  }, [reResolve, checkRinging, handleWsEvent]);

  useEffect(() => { setThreadSource(api, activeAccountId); }, [api, activeAccountId]);

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === activeAccountId) || null,
    [accounts, activeAccountId]
  );

  const isAdmin = me?.role === 'owner' || me?.role === 'admin';
  const canSend = useCallback((accountId?: string | null) => {
    if (!me || me.role !== 'staff') return true;
    return !!accountId && me.accounts.some((a) => a.id === accountId && a.can_send);
  }, [me]);

  // useMemo: khong co gi doi thi cac man dang dung useApp() khong phai ve lai
  const value = useMemo<AppState>(() => ({
    ready, settings, api, wsConnected, accounts, activeAccountId, activeAccount, incomingCall,
    me, needsLogin, isAdmin, canSend, loginWithPassword, logout, refreshMe,
    configure, disconnect, refreshAccounts, setActiveAccount, dismissIncomingCall, subscribe,
    isMuted, toggleMute,
  }), [ready, settings, api, wsConnected, accounts, activeAccountId, activeAccount, incomingCall,
    me, needsLogin, isAdmin, canSend, loginWithPassword, logout, refreshMe,
    configure, disconnect, refreshAccounts, setActiveAccount, dismissIncomingCall, subscribe,
    isMuted, toggleMute]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
