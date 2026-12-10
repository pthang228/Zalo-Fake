import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { AppState as RNAppState } from 'react-native';
import { ApiClient } from '../api/client';
import { WsManager } from '../api/ws';
import { Account, LiveCall, Me, Settings, WsEvent } from '../types';
import * as storage from './storage';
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
  unreadTotal: number;
  me: Me | null;                  // nguoi dang dung app (chu he thong / admin / nhan vien)
  needsLogin: boolean;            // token het han / bi khoa -> hien man dang nhap
  isAdmin: boolean;
  canSend: (accountId?: string | null) => boolean;
  loginWithPassword: (baseUrl: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;

  configure: (settings: Settings) => Promise<void>;
  disconnect: () => Promise<void>;
  refreshAccounts: () => Promise<void>;
  setActiveAccount: (id: string) => Promise<void>;
  dismissIncomingCall: () => void;
  subscribe: (fn: (ev: WsEvent) => void) => () => void;
  refreshUnread: () => Promise<void>;
  isMuted: (threadId: string) => boolean;
  toggleMute: (threadId: string) => Promise<void>;
}

const Ctx = createContext<AppState | null>(null);

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp phai dung trong AppProvider');
  return v;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [activeAccountId, setActiveAccountId] = useState<string | null>(null);
  const [incomingCall, setIncomingCall] = useState<LiveCall | null>(null);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [me, setMe] = useState<Me | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);

  const apiRef = useRef<ApiClient | null>(null);
  const wsRef = useRef<WsManager | null>(null);
  const listenersRef = useRef(new Set<(ev: WsEvent) => void>());
  const activeIdRef = useRef<string | null>(null);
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

  // Tinh tong tin chua doc cua tai khoan dang chon (cho badge tab Tin nhan)
  const refreshUnread = useCallback(async () => {
    const id = activeIdRef.current;
    if (!apiRef.current || !id) { setUnreadTotal(0); return; }
    try {
      const threads = await apiRef.current.listThreads(id);
      setUnreadTotal(threads.reduce((s, t) => s + (t.unread || 0), 0));
    } catch { /* */ }
  }, []);

  const subscribe = useCallback((fn: (ev: WsEvent) => void) => {
    listenersRef.current.add(fn);
    return () => listenersRef.current.delete(fn);
  }, []);

  // Ai dang dung app: token sai / bi khoa / doi mat khau -> ve man dang nhap
  const refreshMe = useCallback(async () => {
    if (!apiRef.current) return;
    try {
      setMe(await apiRef.current.me());
      setNeedsLogin(false);
    } catch (e: any) {
      if (/unauthorized|401/i.test(String(e?.message))) { setMe(null); setNeedsLogin(true); }
    }
  }, []);

  const refreshAccounts = useCallback(async () => {
    if (!apiRef.current) return;
    try {
      const list = await apiRef.current.listAccounts();
      setAccounts(list);
      // Neu chua chon tai khoan, chon cai online dau tien
      setActiveAccountId((cur) => {
        if (cur && list.some((a) => a.id === cur)) return cur;
        const first = list.find((a) => a.online) || list[0];
        return first ? first.id : null;
      });
    } catch (e) {
      // giu nguyen danh sach cu
    }
  }, []);

  // Xu ly moi su kien WebSocket o cap toan cuc (thong bao + cuoc goi den)
  const handleWsEvent = useCallback((ev: WsEvent) => {
    // Chuyen tiep cho cac man hinh dang lang nghe
    listenersRef.current.forEach((l) => l(ev));

    if (ev.type === 'message' || ev.type === 'history_synced' || ev.type === 'contacts_synced') {
      refreshUnread();
    }

    if (ev.type === 'message' && !ev.message.is_self && !mutedRef.current.has(ev.message.thread_id)) {
      const name = ev.message.sender_name || 'Tin nhan moi';
      notifyMessage(name, ev.message.content || '[dinh kem]');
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
  }, [refreshAccounts, refreshUnread]);

  // Mo app (hoac quay lai app / noi lai may chu) khi co nguoi dang goi: WebSocket khong phat lai
  // su kien call_incoming da qua -> hoi may chu cuoc goi dang do chuong cua tung Zalo
  const checkRinging = useCallback(async () => {
    const api = apiRef.current; if (!api) return;
    try {
      const list = await api.listAccounts();
      for (const acc of list) {
        const call = await api.currentCall(acc.id).catch(() => null);
        if (call && call.direction === 'incoming' && call.state === 'ringing') {
          setIncomingCall((cur) => cur ?? call);
          return;
        }
      }
    } catch { /* may chu chua san sang */ }
  }, []);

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
    setApi(client);
    connectWs(s);
    refreshAccounts();
    refreshMe();
  }, [connectWs, refreshAccounts, refreshMe]);

  // Chon lai Wi-Fi / tunnel (chay nen, khong chan app). Doi dia chi thi ket noi lai.
  const reResolve = useCallback(async () => {
    const cur = settingsRef.current;
    if (!cur) return;
    try {
      const next = await resolveBackend(cur);
      await storage.saveSettings(next);
      if (next.baseUrl !== settingsRef.current?.baseUrl) apply(next);
      else { settingsRef.current = next; setSettings(next); }
    } catch { /* giu nguyen */ }
  }, [apply]);

  const configure = useCallback(async (entered: Settings) => {
    const s = withEnteredUrl({ ...settingsRef.current, ...entered });
    settingsRef.current = s;
    await storage.saveSettings(s);
    setSettings(s);
    const client = new ApiClient(s.baseUrl, s.token);
    apiRef.current = client;
    setApi(client);
    connectWs(s);
    await refreshAccounts();
    await refreshMe();
  }, [connectWs, refreshAccounts, refreshMe]);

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
    setMe(null); setAccounts([]); setNeedsLogin(true);
  }, []);

  // Ngat: xoa setting da luu roi ket noi lai bang mac dinh (khong ve man Setup nua)
  const disconnect = useCallback(async () => {
    await storage.clearSettings();
    const s: Settings = { baseUrl: DEFAULT_BACKEND_URL, token: DEFAULT_API_TOKEN };
    settingsRef.current = s;
    setSettings(s);
    const client = new ApiClient(s.baseUrl, s.token);
    apiRef.current = client;
    setApi(client);
    connectWs(s);
    await refreshAccounts();
  }, [connectWs, refreshAccounts]);

  const setActiveAccount = useCallback(async (id: string) => {
    setActiveAccountId(id);
    await storage.saveActiveAccount(id);
  }, []);

  const dismissIncomingCall = useCallback(() => setIncomingCall(null), []);

  // Khoi tao: tu dong ket noi backend mac dinh (khong con man Setup bat buoc)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try { await setupNotifications(); } catch { /* */ }
      try { setMuted(new Set(await storage.loadMuted())); } catch { /* */ }
      let saved: Settings | null = null;
      try { saved = await storage.loadSettings(); } catch { /* */ }
      try { const active = await storage.loadActiveAccount(); if (active) setActiveAccountId(active); } catch { /* */ }
      // Dung setting da luu, neu chua co thi dung mac dinh nhung san trong code
      const s: Settings = saved || { baseUrl: DEFAULT_BACKEND_URL, token: DEFAULT_API_TOKEN };
      settingsRef.current = s;
      setSettings(s);
      try {
        const client = new ApiClient(s.baseUrl, s.token);
        apiRef.current = client;
        setApi(client);
        connectWs(s);
        // Khong cho backend tra loi moi vao app: backend chet thi fetch treo ~1 phut
        refreshAccounts();
        if (!s.token) setNeedsLogin(true); else refreshMe();
      } catch { /* */ }
      if (!cancelled) setReady(true);
      reResolve(); // chay nen: o nha -> Wi-Fi, ra ngoai -> tunnel
    })();
    return () => { cancelled = true; wsRef.current?.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Quay lai app (co the da doi mang) -> chon lai dia chi
  useEffect(() => {
    const sub = RNAppState.addEventListener('change', (st) => { if (st === 'active') { reResolve(); checkRinging(); } });
    return () => sub.remove();
  }, [reResolve]);

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === activeAccountId) || null,
    [accounts, activeAccountId]
  );

  // Khi doi tai khoan -> cap nhat ref + tinh lai so tin chua doc
  useEffect(() => {
    activeIdRef.current = activeAccountId;
    refreshUnread();
  }, [activeAccountId, refreshUnread]);

  const isAdmin = me?.role === 'owner' || me?.role === 'admin';
  const canSend = useCallback((accountId?: string | null) => {
    if (!me || me.role !== 'staff') return true;
    return !!accountId && me.accounts.some((a) => a.id === accountId && a.can_send);
  }, [me]);

  const value: AppState = {
    ready, settings, api, wsConnected, accounts, activeAccountId, activeAccount, incomingCall, unreadTotal,
    me, needsLogin, isAdmin, canSend, loginWithPassword, logout, refreshMe,
    configure, disconnect, refreshAccounts, setActiveAccount, dismissIncomingCall, subscribe, refreshUnread,
    isMuted, toggleMute,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
