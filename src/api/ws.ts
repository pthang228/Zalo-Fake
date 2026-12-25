import { WsEvent } from '../types';

type Listener = (ev: WsEvent) => void;

// May chu gui 'ping' moi 30 giay. Qua 75 giay khong thay gi = ket noi da chet ma dien thoai khong biet
// (vd. Wi-Fi cua may chu rot 1 luc) -> phai tu noi lai, khong thi app im lang mai.
const SILENT_MS = 75000;
const CONNECT_MS = 8000; // mang rot thi iPhone cho toi 75 giay moi bao loi -> qua 8 giay chua noi duoc thi noi lai tu dau

// Quan ly ket noi WebSocket toi backend, tu dong ket noi lai khi rot.
export class WsManager {
  private url: string;
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private reconnectTimer: any = null;
  private closedByUser = false;
  private failed = false;   // lan noi gan nhat khong thanh -> cho 3 giay; vua rot thi noi lai ngay
  private lastSeen = 0;
  private pings = false;    // may chu nay co gui ping khong
  private watchdog: any = null;
  private slow: any = null;
  onStatusChange?: (connected: boolean) => void;

  constructor(baseUrl: string, token: string) {
    // http(s)://host:port -> ws(s)://host:port/ws?token=...
    const wsBase = baseUrl.replace(/^http/, 'ws').replace(/\/$/, '');
    this.url = `${wsBase}/ws?token=${encodeURIComponent(token)}`;
  }

  connect() {
    this.closedByUser = false;
    this.watchdog ??= setInterval(() => this.wake(), 20000);
    this.open();
  }

  // Goi khi app vua mo lai (va moi 20 giay): ket noi da dong / da chet thi noi lai ngay.
  // renew: app vua nam nen 1 luc -> dien thoai co the da cat ket noi ma chua bao -> noi moi luon, khong cho
  wake(renew = false) {
    if (this.closedByUser) return;
    const state = this.ws?.readyState; const quiet = Date.now() - this.lastSeen;
    if (state === WebSocket.CONNECTING && quiet < CONNECT_MS) return;
    if (state === WebSocket.OPEN && !renew && !(this.pings && quiet > SILENT_MS)) return;
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    this.open();
  }

  private open() {
    const old = this.ws;
    this.ws = null; // tu day su kien cua ket noi cu bi bo qua
    try { old?.close(); } catch { /* */ }
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.failed = true;
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    this.lastSeen = Date.now();
    clearTimeout(this.slow);
    this.slow = setTimeout(() => {
      if (this.ws !== ws || ws.readyState !== WebSocket.CONNECTING) return;
      this.onStatusChange?.(false); this.failed = true; this.open();
    }, CONNECT_MS);

    ws.onopen = () => { if (this.ws === ws) { this.failed = false; this.lastSeen = Date.now(); this.onStatusChange?.(true); } };

    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      this.lastSeen = Date.now();
      try {
        const ev = JSON.parse(e.data) as WsEvent;
        if (ev.type === 'ping') { this.pings = true; return; }
        this.listeners.forEach((l) => l(ev));
      } catch { /* bo qua */ }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.onStatusChange?.(false);
      if (!this.closedByUser) this.scheduleReconnect();
    };

    ws.onerror = () => {
      try { ws.close(); } catch { /* */ }
    };
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.closedByUser) this.open();
    }, this.failed ? 3000 : 300);
    this.failed = true;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  close() {
    this.closedByUser = true;
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    clearInterval(this.watchdog); this.watchdog = null; clearTimeout(this.slow);
    try { this.ws?.close(); } catch { /* */ }
    this.ws = null;
  }
}
