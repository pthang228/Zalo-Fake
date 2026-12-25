import { Platform } from 'react-native';
import { Account, AdminUser, LiveCall, SearchAll, SearchFilter, AuditEntry, BookingReport, CalendarResp, CalendarStatus, Call, Company, Contact, IrregularShift, Me, Message, PhoneSyncStatus, Shortcut, Sticker, Thread } from '../types';

const LOAD_MS = 15000;          // tai tin / danh sach hoi thoai
const SEND_MS = 20000;          // gui chu, sticker
const UPLOAD_MS = 15 * 60000;   // gui anh, video, file, ghi am
const STALL_MS = 40000;         // dang tai len ma dung im qua lau

// Qua `ms` chua xong thi bo: may chu rot mang co the treo yeu cau ca phut ma khong bao loi. 0 = khong gioi han
async function within<T>(ms: number, run: (signal?: AbortSignal) => Promise<T>): Promise<T> {
  if (!ms) return run();
  const c = new AbortController(); let late = false;
  const t = setTimeout(() => { late = true; c.abort(); }, ms);
  try { return await run(c.signal); }
  catch (e) { throw late ? new Error('Máy chủ không trả lời') : e; }
  finally { clearTimeout(t); }
}

// 1 tep trong FormData: dien thoai tu doc tep theo uri, trinh duyet thi can noi dung that
async function addFile(form: FormData, field: string, a: { uri: string; name: string; mime: string }) {
  if (Platform.OS === 'web') form.append(field, await (await fetch(a.uri)).blob(), a.name);
  else form.append(field, { uri: a.uri, name: a.name, type: a.mime } as any);
}

// REST client goi backend ZaloFake. Tao voi baseUrl + token.
export class ApiClient {
  baseUrl: string;
  token: string;

  constructor(baseUrl: string, token: string) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.token = token;
  }

  private async req<T>(path: string, options: RequestInit = {}, ms = 0): Promise<T> {
    const [res, text] = await within(ms, async (signal) => {
      const r = await fetch(`${this.baseUrl}/api${path}`, {
        ...options,
        signal: signal ?? options.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.token}`,
          ...(options.headers || {}),
        },
      });
      return [r, await r.text()] as const;
    });
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
    if (!res.ok) {
      throw new Error(data?.error || `HTTP ${res.status}`);
    }
    return data as T;
  }

  health() {
    return this.req<{ ok: boolean; ts: number }>('/health');
  }

  // --- accounts ---
  listAccounts() {
    return this.req<{ accounts: Account[] }>('/accounts').then((r) => r.accounts);
  }
  loginCookie(payload: { cookie: any; imei: string; userAgent: string }) {
    return this.req<{ account: Account }>('/accounts/login/cookie', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) => r.account);
  }
  loginQR() {
    // Chay nen: tra ve ngay. Ma QR + ket qua den qua WebSocket ('qr'/'qr_success'/'qr_failed').
    return this.req<{ started: boolean }>('/accounts/login/qr', { method: 'POST' });
  }
  removeAccount(id: string, remove = false) {
    return this.req<{ ok: boolean }>(`/accounts/${id}?remove=${remove}`, { method: 'DELETE' });
  }
  reconnectAccount(id: string) {
    return this.req<{ account: Account }>(`/accounts/${id}/reconnect`, { method: 'POST' }).then((r) => r.account);
  }
  // Thong bao qua Telegram
  telegramStatus() {
    return this.req<{ enabled: boolean; linked: boolean; chatName: string | null }>('/notify/telegram');
  }
  telegramLink() {
    return this.req<{ url: string; bot: string }>('/notify/telegram/link', { method: 'POST' });
  }
  telegramTest() {
    return this.req<{ ok: boolean }>('/notify/telegram/test', { method: 'POST' });
  }
  telegramUnlink() {
    return this.req<{ ok: boolean }>('/notify/telegram', { method: 'DELETE' });
  }

  syncContacts(id: string) {
    return this.req<{ ok: boolean }>(`/accounts/${id}/sync`, { method: 'POST' });
  }
  // fresh: bat may chu hoi lai Zalo (keo xuong de lam moi); binh thuong may chu tra ngay ban dang co
  getContacts(id: string, fresh = false) {
    return this.req<{ friends: Contact[]; groups: Contact[] }>(`/accounts/${id}/contacts${fresh ? '?fresh=1' : ''}`);
  }
  fetchHistory(id: string, groupCount = 50) {
    return this.req<{ ok: boolean }>(`/accounts/${id}/history`, {
      method: 'POST',
      body: JSON.stringify({ groupCount }),
    });
  }

  // --- dong bo tin nhan tu Zalo tren dien thoai (thu nghiem) ---
  startPhoneSync(id: string) {
    return this.req<PhoneSyncStatus>(`/accounts/${id}/sync-phone`, { method: 'POST' });
  }
  phoneSyncStatus(id: string) {
    return this.req<PhoneSyncStatus>(`/accounts/${id}/sync-phone`);
  }
  cancelPhoneSync(id: string) {
    return this.req<PhoneSyncStatus>(`/accounts/${id}/sync-phone`, { method: 'DELETE' });
  }

  // --- tong ket dat phong ---
  // ai=true: nho trinh doc AI tren may tinh doc lai (ket qua AI ve sau vai phut, goi lai de cap nhat)
  bookingReport(from: number, to: number, accountIds?: string[], ai = false) {
    const acc = accountIds?.length ? `&accounts=${accountIds.map(encodeURIComponent).join(',')}` : '';
    return this.req<BookingReport>(`/report/bookings?from=${from}&to=${to}${acc}${ai ? '&ai=1' : ''}`);
  }

  // --- threads ---
  // Danh sach + hoi thoai "My Documents" (backend tu tim, null neu chua co)
  listThreads(accountId: string) {
    return this.req<{ threads: Thread[]; cloud?: Thread | null }>(`/accounts/${accountId}/threads`, {}, LOAD_MS)
      .then((r) => ({ threads: r.threads, cloud: r.cloud ?? null }));
  }
  // De chon nguoi nhan: nhieu hoi thoai nhung chi ten + anh
  listTargets(accountId: string, limit = 2000) {
    return this.req<{ threads: Contact[]; cloud?: Contact | null }>(`/accounts/${accountId}/threads?brief=1&limit=${limit}`)
      .then((r) => ({ threads: r.threads, cloud: r.cloud ?? null }));
  }
  markRead(accountId: string, threadId: string) {
    return this.req<{ ok: boolean }>(`/accounts/${accountId}/threads/${threadId}/read`, { method: 'POST' });
  }
  clearHistory(accountId: string, threadId: string) {
    return this.req<{ ok: boolean }>(`/accounts/${accountId}/threads/${threadId}/history`, { method: 'DELETE' });
  }
  markAllRead(accountId: string) {
    return this.req<{ ok: boolean }>(`/accounts/${accountId}/read-all`, { method: 'POST' });
  }

  // --- messages ---
  listMessages(accountId: string, threadId: string, opts: { limit?: number; before?: number } = {}) {
    const q = new URLSearchParams();
    if (opts.limit) q.set('limit', String(opts.limit));
    if (opts.before) q.set('before', String(opts.before));
    const qs = q.toString() ? `?${q.toString()}` : '';
    return this.req<{ messages: Message[] }>(`/accounts/${accountId}/threads/${threadId}/messages${qs}`, {}, LOAD_MS)
      .then((r) => r.messages);
  }
  // Tra ve ca tin nhan + moc da xem/da nhan cua hoi thoai
  loadThread(accountId: string, threadId: string, opts: { limit?: number } = {}) {
    const q = new URLSearchParams();
    if (opts.limit) q.set('limit', String(opts.limit));
    const qs = q.toString() ? `?${q.toString()}` : '';
    return this.req<{ messages: Message[]; seenTs: number; deliveredTs: number }>(`/accounts/${accountId}/threads/${threadId}/messages${qs}`, {}, LOAD_MS);
  }
  sendMessage(accountId: string, payload: { threadId: string; threadType: string; text: string; replyToMsgId?: string }) {
    // Tin that ve qua WebSocket (selfListen echo), o day chi co id cua no
    return this.req<{ ok: boolean; msgIds?: string[] }>(`/accounts/${accountId}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }, SEND_MS);
  }
  reactMessage(accountId: string, payload: { msgId: string; threadId: string; threadType: string; icon: string }) {
    return this.req<{ ok: boolean }>(`/accounts/${accountId}/reaction`, { method: 'POST', body: JSON.stringify(payload) });
  }
  undoMessage(accountId: string, payload: { msgId: string; threadId: string; threadType: string }) {
    return this.req<{ ok: boolean }>(`/accounts/${accountId}/undo`, { method: 'POST', body: JSON.stringify(payload) });
  }
  // Tim kieu Zalo (khong dau): lien he + nhom + tin nhan gom theo hoi thoai
  // signal: huy yeu cau da cu (go tiep / roi man hinh) -> khong chiem cho cua cac man khac
  searchAll(accountId: string, q: string, opts: { filter?: SearchFilter; offset?: number; limit?: number; signal?: AbortSignal } = {}) {
    const p = new URLSearchParams({ q });
    if (opts.filter) p.set('filter', opts.filter);
    if (opts.offset) p.set('offset', String(opts.offset));
    if (opts.limit) p.set('limit', String(opts.limit));
    return this.req<SearchAll>(`/accounts/${accountId}/search/all?${p.toString()}`, { signal: opts.signal });
  }
  searchThread(accountId: string, threadId: string, q: string, opts: { filter?: SearchFilter; offset?: number; signal?: AbortSignal } = {}) {
    const p = new URLSearchParams({ q, threadId });
    if (opts.filter) p.set('filter', opts.filter);
    if (opts.offset) p.set('offset', String(opts.offset));
    return this.req<{ total: number; messages: Message[] }>(`/accounts/${accountId}/search?${p.toString()}`, { signal: opts.signal });
  }
  sendTyping(accountId: string, payload: { threadId: string; threadType: string }) {
    return this.req<{ ok: boolean }>(`/accounts/${accountId}/typing`, { method: 'POST', body: JSON.stringify(payload) });
  }
  sendSeen(accountId: string, payload: { threadId: string; threadType: string }) {
    return this.req<{ ok: boolean }>(`/accounts/${accountId}/seen`, { method: 'POST', body: JSON.stringify(payload) });
  }
  sendFriendRequest(accountId: string, payload: { userId: string; msg?: string }) {
    return this.req<{ ok: boolean }>(`/accounts/${accountId}/friend-request`, { method: 'POST', body: JSON.stringify(payload) });
  }
  searchStickers(accountId: string, q: string) {
    return this.req<{ stickers: Sticker[] }>(`/accounts/${accountId}/stickers?q=${encodeURIComponent(q)}`).then((r) => r.stickers);
  }
  sendSticker(accountId: string, payload: { stickerId: number; cateId: number; type: number; threadId: string; threadType: string }) {
    return this.req<{ ok: boolean; msgIds?: string[] }>(`/accounts/${accountId}/sticker`, { method: 'POST', body: JSON.stringify(payload) }, SEND_MS);
  }
  async sendVoice(accountId: string, opts: { uri: string; name: string; mime: string; threadId: string; threadType: string }): Promise<void> {
    const form = new FormData();
    await addFile(form, 'file', opts);
    form.append('threadId', opts.threadId);
    form.append('threadType', opts.threadType);
    await this.upload(`/accounts/${accountId}/voice`, form);
  }

  // XMLHttpRequest vi fetch khong bao duoc da tai len toi dau. KHONG dat Content-Type -> de tu them boundary cho multipart
  private upload(path: string, form: FormData, onProgress?: (part: number) => void) {
    return new Promise<any>((resolve, reject) => {
      const x = new XMLHttpRequest();
      let idle: any; let sent = false;
      const end = (error: string | null, data?: any) => { clearTimeout(idle); if (error === null) resolve(data); else reject(new Error(error)); };
      // Dang tai len ma dung im = rot mang. Tai len xong thi cho may chu chuyen tiep cho Zalo (video dai co the vai phut)
      const wait = () => {
        clearTimeout(idle);
        idle = setTimeout(() => { end(sent ? 'Máy chủ không trả lời' : 'Mạng rớt giữa chừng'); x.abort(); }, sent ? UPLOAD_MS : STALL_MS);
      };
      x.open('POST', `${this.baseUrl}/api${path}`);
      x.setRequestHeader('Authorization', `Bearer ${this.token}`);
      x.timeout = UPLOAD_MS;
      x.upload.onprogress = (e) => {
        if (e.total > 0) { sent = e.loaded >= e.total; onProgress?.(Math.min(e.loaded / e.total, 1)); }
        wait();
      };
      x.onload = () => {
        let data: any = null;
        try { data = JSON.parse(x.responseText); } catch { /* */ }
        end(x.status >= 200 && x.status < 300 ? null : data?.error || `HTTP ${x.status}`, data);
      };
      x.onerror = () => end('Network request failed');
      x.ontimeout = () => end('Máy chủ không trả lời');
      wait();
      x.send(form);
    });
  }

  // Gui NHIEU anh/video trong 1 tin (album, toi da 15/tin - goi tach batch o tren)
  async sendMedia(accountId: string, opts: {
    assets: { uri: string; name: string; mime: string; width?: number; height?: number }[];
    kind: 'image' | 'video' | 'file'; threadId: string; threadType: string; caption?: string;
  }, onProgress?: (part: number) => void): Promise<void> {
    const form = new FormData();
    const widths: number[] = [], heights: number[] = [];
    for (const a of opts.assets) {
      await addFile(form, 'files', a);
      widths.push(a.width || 0);
      heights.push(a.height || 0);
    }
    form.append('threadId', opts.threadId);
    form.append('threadType', opts.threadType);
    form.append('kind', opts.kind);
    form.append('widths', JSON.stringify(widths));
    form.append('heights', JSON.stringify(heights));
    if (opts.caption) form.append('caption', opts.caption);
    await this.upload(`/accounts/${accountId}/attachment`, form, onProgress); // tin that ve qua WebSocket (selfListen echo)
  }

  forwardMessage(accountId: string, payload: { msgId?: string; msgIds?: string[]; text?: string; note?: string; targets: { id: string; type: string }[] }) {
    return this.req<{ ok: boolean; forwarded: number; failed?: { id: string; error: string }[] }>(`/accounts/${accountId}/forward`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // --- dang nhap nhan vien / admin ---
  login(username: string, password: string, device?: string) {
    return this.req<{ token: string; me: Me }>('/auth/login', { method: 'POST', body: JSON.stringify({ username, password, device }) });
  }
  me() {
    return this.req<{ me: Me }>('/auth/me').then((r) => r.me);
  }
  logout() {
    return this.req<{ ok: boolean }>('/auth/logout', { method: 'POST' });
  }
  changePassword(oldPassword: string, newPassword: string) {
    return this.req<{ ok: boolean }>('/auth/password', { method: 'POST', body: JSON.stringify({ oldPassword, newPassword }) });
  }

  // --- quan ly (admin) ---
  listUsers() {
    return this.req<{ users: AdminUser[] }>('/admin/users').then((r) => r.users);
  }
  createUser(u: { username: string; password: string; display_name?: string; role?: 'admin' | 'staff'; can_report?: boolean; company_id?: string; zalo?: { account_id: string; can_send: boolean }[] }) {
    return this.req<{ user: AdminUser }>('/admin/users', { method: 'POST', body: JSON.stringify(u) }).then((r) => r.user);
  }
  updateUser(id: string, patch: { display_name?: string; role?: 'admin' | 'staff'; active?: boolean; can_report?: boolean; password?: string; zalo?: { account_id: string; can_send: boolean }[] }) {
    return this.req<{ user: AdminUser }>(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }).then((r) => r.user);
  }
  audit(params: { before?: number; userId?: string; accountId?: string; limit?: number } = {}) {
    const q = Object.entries(params).filter(([, v]) => v != null).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');
    return this.req<{ entries: AuditEntry[] }>(`/admin/audit${q ? `?${q}` : ''}`).then((r) => r.entries);
  }
  listCompanies() {
    return this.req<{ companies: Company[] }>('/admin/companies').then((r) => r.companies);
  }
  createCompany(name: string) {
    return this.req<{ company: Company }>('/admin/companies', { method: 'POST', body: JSON.stringify({ name }) }).then((r) => r.company);
  }
  renameCompany(id: string, name: string) {
    return this.req<{ ok: boolean }>(`/admin/companies/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) });
  }
  moveAccountToCompany(accountId: string, companyId: string) {
    return this.req<{ ok: boolean }>(`/admin/accounts/${accountId}/company`, { method: 'POST', body: JSON.stringify({ companyId }) });
  }
  googleServiceAccount() {
    return this.req<{ configured: boolean; email: string | null }>('/admin/google-service-account');
  }
  setGoogleServiceAccount(json: string) {
    return this.req<{ configured: boolean; email: string | null }>('/admin/google-service-account', { method: 'POST', body: JSON.stringify({ json }) });
  }

  // --- lich phong + ca bat quy tac ---
  calendar(from: string, to: string) {
    return this.req<CalendarResp>(`/calendar?from=${from}&to=${to}`);
  }
  setCalendarCell(accountId: string, cell: { date: string; room: string; slot: number; status: string }) {
    return this.req<{ ok: boolean; from: string; to: string }>(`/calendar/${accountId}/cell`, { method: 'POST', body: JSON.stringify(cell) });
  }
  syncCalendar(accountId: string) {
    return this.req<{ ok: boolean; reason?: string; changed?: number }>(`/calendar/${accountId}/sync`, { method: 'POST' });
  }
  setCalendarLink(accountId: string, link: string | null) {
    return this.req<{ calendar: CalendarStatus; sync: { ok: boolean; reason?: string } | null }>(`/calendar/${accountId}/config`, { method: 'PUT', body: JSON.stringify({ link }) });
  }
  createIrregular(s: Partial<IrregularShift> & { account_id: string; date: string; room: string; start: string; end: string }) {
    return this.req<{ shift: IrregularShift }>('/irregular', { method: 'POST', body: JSON.stringify(s) }).then((r) => r.shift);
  }
  updateIrregular(id: string, patch: Partial<IrregularShift>) {
    return this.req<{ shift: IrregularShift }>(`/irregular/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }).then((r) => r.shift);
  }
  cancelIrregular(id: string) {
    return this.req<{ ok: boolean }>(`/irregular/${id}`, { method: 'DELETE' });
  }

  // --- goi thoai / video (WebRTC qua backend) ---
  callIce() {
    return this.req<{ iceServers: any[] }>('/calls/ice').then((r) => r.iceServers);
  }
  startCall(accountId: string, body: { threadId: string; peerName?: string | null; video: boolean; offer: string }) {
    return this.req<{ call: LiveCall; answer: string }>(`/accounts/${accountId}/calls/start`, { method: 'POST', body: JSON.stringify(body) });
  }
  currentCall(accountId: string) {
    return this.req<{ call: LiveCall | null }>(`/accounts/${accountId}/calls/current`).then((r) => r.call);
  }
  answerCall(accountId: string, callId: string, body: { offer: string; video: boolean }) {
    return this.req<{ call: LiveCall; answer: string }>(`/accounts/${accountId}/calls/${callId}/answer`, { method: 'POST', body: JSON.stringify(body) });
  }
  rejectCall(accountId: string, callId: string) {
    return this.req<{ ok: boolean }>(`/accounts/${accountId}/calls/${callId}/reject`, { method: 'POST' });
  }
  hangupCall(accountId: string, callId: string) {
    return this.req<{ ok: boolean }>(`/accounts/${accountId}/calls/${callId}/hangup`, { method: 'POST' });
  }
  callMedia(accountId: string, callId: string, body: { mic?: boolean; camera?: boolean }) {
    return this.req<{ call: LiveCall }>(`/accounts/${accountId}/calls/${callId}/media`, { method: 'POST', body: JSON.stringify(body) });
  }

  // --- phim tat gui nhanh ---
  listShortcuts() {
    return this.req<{ shortcuts: Shortcut[] }>('/shortcuts').then((r) => r.shortcuts);
  }
  createShortcut(name: string, category?: string | null) {
    return this.req<{ shortcut: Shortcut }>('/shortcuts', { method: 'POST', body: JSON.stringify({ name, category }) }).then((r) => r.shortcut);
  }
  updateShortcut(id: string, patch: { name?: string; category?: string | null; itemOrder?: string[] }) {
    return this.req<{ shortcut: Shortcut }>(`/shortcuts/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }).then((r) => r.shortcut);
  }
  reorderShortcuts(ids: string[]) {
    return this.req<{ shortcuts: Shortcut[] }>('/shortcuts/order', { method: 'POST', body: JSON.stringify({ ids }) }).then((r) => r.shortcuts);
  }
  deleteShortcut(id: string) {
    return this.req<{ ok: boolean }>(`/shortcuts/${id}`, { method: 'DELETE' });
  }
  addShortcutItems(id: string, payload: { accountId: string; msgIds?: string[]; text?: string; sticker?: Omit<Sticker, 'url'> }) {
    return this.req<{ shortcut: Shortcut; added: number; skipped: number }>(`/shortcuts/${id}/items`, { method: 'POST', body: JSON.stringify(payload) });
  }
  // Tai 1 anh/video tu may vao phim tat (video kem anh bia de khach thay video, khong phai file)
  async uploadShortcutItem(id: string, a: { uri: string; name: string; mime: string; kind: 'image' | 'video'; width?: number; height?: number; duration?: number; thumbUri?: string | null }) {
    const form = new FormData();
    await addFile(form, 'file', a);
    if (a.thumbUri) await addFile(form, 'thumb', { uri: a.thumbUri, name: 'thumb.jpg', mime: 'image/jpeg' });
    form.append('kind', a.kind);
    if (a.width) form.append('width', String(a.width));
    if (a.height) form.append('height', String(a.height));
    if (a.duration) form.append('duration', String(a.duration));
    const res = await fetch(`${this.baseUrl}/api/shortcuts/${id}/upload`, { method: 'POST', headers: { Authorization: `Bearer ${this.token}` }, body: form });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
    return data.shortcut as Shortcut;
  }
  sendShortcut(accountId: string, id: string, dest: { threadId: string; threadType: string }) {
    return this.req<{ ok: boolean; items: number }>(`/accounts/${accountId}/shortcuts/${id}/send`, { method: 'POST', body: JSON.stringify(dest) });
  }

  // --- calls ---
  listCalls(accountId: string) {
    return this.req<{ calls: Call[] }>(`/accounts/${accountId}/calls`).then((r) => r.calls);
  }
}
