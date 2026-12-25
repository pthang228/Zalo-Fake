// Kieu du lieu khop voi backend ZaloFake

export interface Settings {
  baseUrl: string; // dia chi dang dung, vd http://192.168.1.10:8080
  token: string;
  lanUrl?: string;     // dia chi trong nha (chung Wi-Fi)
  tunnelUrl?: string;  // dia chi Cloudflare Tunnel (https://…trycloudflare.com), tu cap nhat
  beacon?: string;     // kenh ntfy.sh noi backend dang dia chi tunnel moi (hoc tu backend khi o nha)
}

export interface Account {
  id: string;
  display_name: string | null;
  phone: string | null;
  avatar: string | null;
  login_method: 'cookie' | 'qr';
  status: 'online' | 'offline' | 'error';
  last_error: string | null;
  last_login: number | null;
  created_at: number;
  online: boolean;
  can_send?: boolean; // nhan vien chi xem: false
}

export interface Contact {
  id: string;
  type: 'user' | 'group';
  name: string | null;
  avatar: string | null;
}

export interface Thread {
  account_id: string;
  id: string;
  type: 'user' | 'group';
  name: string | null;
  avatar: string | null;
  last_message: string | null;
  last_ts: number;
  unread: number;
}

export interface Message {
  account_id: string;
  id: string;
  thread_id: string;
  thread_type: 'user' | 'group';
  sender_id: string | null;
  sender_name: string | null;
  content: string | null;
  msg_type: string;
  attachments: any | null;
  ts: number;
  is_self: boolean;
  reactions?: Record<string, string[]> | null;
  sent_by_name?: string; // nhan vien da gui tin nay qua ZaloFake
  recalled?: boolean;
  quote?: MessageQuote | null; // tin nay tra loi tin nao
  // --- Chi co tren may nay: bong bong vua gui tu app, cho ban that tu Zalo (chat/outbox.ts) ---
  localId?: string;                      // khoa cua dong; giu nguyen khi tin that ve thay -> khong nhay
  state?: 'sending' | 'sent' | 'failed'; // khong co = tin that. sent: may chu da gui, cho tin that ve
  at?: number;                           // cho dung trong danh sach (thay cho ts)
  sentId?: string;                       // id that may chu bao ve
  out?: Outgoing;                        // de gui lai khi loi
  error?: string;
}

// Noi dung gui tu app
export interface UploadAsset { uri: string; name: string; mime: string; width?: number; height?: number; size?: number }
export type Outgoing =
  | { kind: 'text'; text: string; replyTo?: string }
  | { kind: 'sticker'; sticker: Omit<Sticker, 'url'>; url: string | null }
  | { kind: 'image' | 'video' | 'file' | 'voice'; asset: UploadAsset };

// Vet noi "tra loi tin" kieu Zalo
export interface MessageQuote {
  msgId: string | null; cliMsgId: string | null; ownerId: string | null; isSelf: boolean;
  sender: string | null; text: string; thumb: string | null; ts: number | null;
}

// Phim tat gui nhanh (anh+video phong, quy dinh, khuyen mai, bang gia, QR, dia chi)
export interface Sticker { stickerId: number; cateId: number; type: number; url: string | null }
export interface ShortcutItem {
  id: string;
  kind: 'image' | 'video' | 'text' | 'file' | 'sticker';
  stickerId?: number; cateId?: number; type?: number; // kind = sticker
  text?: string;
  name?: string;
  url?: string | null;
  thumb?: string | null;
  duration?: number;
}
export interface Shortcut {
  id: string;
  name: string;
  category: string | null;
  items: ShortcutItem[];
}

export interface Call {
  id: string;
  account_id: string;
  peer_id: string | null;
  peer_name: string | null;
  direction: 'incoming' | 'outgoing';
  call_type: 'audio' | 'video';
  state: 'ringing' | 'missed' | 'ended' | 'answered';
  ts: number;
}

// --- Tong ket dat phong (GET /api/report/bookings) ---
export type BookingStatus = 'paid_full' | 'deposit_paid' | 'proof_sent' | 'unpaid';

export interface BookingEvidence {
  ts: number;
  kind: 'confirm' | 'deposit_request' | 'deposit_ack' | 'full_ack' | 'customer_text' | 'customer_photo';
  is_self: boolean;
  text: string | null;
  image: string | null;   // anh chuyen khoan cua khach
  amount: number | null;  // VND
}

export interface Booking {
  key: string;
  account_id: string;
  account_name: string | null;
  thread_id: string;
  customer_name: string | null;
  customer_avatar: string | null;
  room: string | null;
  stay_date: string | null;   // YYYY-MM-DD
  slot: string | null;
  time_text: string | null;
  price: number | null;
  deposit_requested: number | null;
  paid: number;
  remaining: number | null;
  status: BookingStatus;
  status_label: string;
  confirmed_at: number | null;
  last_event_at: number;
  received_in_range: number;
  evidence: BookingEvidence[];
  review?: string[];          // ly do "Can xem lai" (luat khong chac / AI doc khac)
  thread_last_ts?: number;    // tin moi nhat cua hoi thoai (xep giong tab Tin nhan)
  ai?: { status: BookingStatus; status_label: string; price: number | null; confidence: string | null; evidence: string[]; note: string | null };
}

// Don chi AI thay (luat khong ra)
export interface AiOnlyBooking {
  key: string; account_id: string; account_name: string | null; thread_id: string;
  customer_name: string | null; customer_avatar: string | null;
  room: string | null; stay_date: string | null; time_text: string | null; price: number | null;
  status: BookingStatus; status_label: string; confidence: string | null; evidence: string[]; note: string | null; review: string[];
  thread_last_ts?: number;
}

export interface AiReviewStatus {
  state: 'idle' | 'running' | 'done';
  total: number; done: number; failed: number; error?: string | null;
  startedAt?: number; finishedAt?: number | null; workerOnline: boolean;
}

export type PhoneSyncState =
  | 'idle' | 'starting' | 'requesting' | 'waiting_phone' | 'downloading' | 'importing' | 'finishing'
  | 'done' | 'error' | 'cancelled';

export interface PhoneSyncStatus {
  state: PhoneSyncState;
  message: string;
  startedAt?: number;
  finishedAt?: number | null;
  result?: { totals: { files: number; saved: number; skipped: number; failed: number } } | null;
}

export interface NewCustomer { account_id: string; thread_id: string; name: string | null; avatar: string | null; first_ts: number }
export interface NewCustomers { total: number; byAccount: Record<string, number>; list: NewCustomer[] }

export interface BookingReport {
  irregular?: IrregularReport; // ca bat quy tac trong khung gio
  newCustomers?: NewCustomers; // khach moi: nguoi la nhan toi lan dau trong khung gio
  from: number;
  to: number;
  accounts: { id: string; name: string | null; online: boolean; data_from: number | null; data_to: number | null }[];
  warnings: string[];
  totals: { bookings: number; paid_full: number; deposit_paid: number; proof_sent: number; unpaid: number; revenue: number; received_in_range: number; review?: number; ai_only?: number };
  bookings: Booking[];
  ai_only?: AiOnlyBooking[];
  ai?: AiReviewStatus;
}

export type WsEvent =
  | { type: 'connected'; ts: number }
  | { type: 'ping' } // may chu gui moi 30 giay, xem api/ws.ts
  | { type: 'message'; accountId: string; message: Message; thread?: Thread | null } // thread: dong hoi thoai sau khi cap nhat
  | { type: 'history_message'; accountId: string; message: Message }
  | { type: 'history_synced'; accountId: string; count?: number; groupMessagesSaved?: number }
  | { type: 'call'; accountId: string; call: Call }
  | { type: 'account_status'; accountId: string; status: string; error?: string }
  | { type: 'qr'; qrId?: string; image: string }
  | { type: 'qr_success'; account: Account }
  | { type: 'qr_failed'; error: string }
  | { type: 'contacts_synced'; accountId: string; friends: number; groups: number; reason?: string }
  | { type: 'thread_read'; accountId: string; threadIds: string[] | null } // da doc (may khac / nhan vien khac); null = tat ca
  | { type: 'reaction'; accountId: string; msgId: string; reactions: Record<string, string[]> }
  | { type: 'recalled'; accountId: string; msgId: string }
  | { type: 'deleted'; accountId: string; threadId: string; msgIds: string[] }
  | { type: 'typing'; accountId: string; threadId: string }
  | { type: 'seen'; accountId: string; threadId: string; ts?: number }
  | { type: 'delivered'; accountId: string; threadId: string; ts?: number }
  | { type: 'calendar_changed'; accountId: string; dates: string[]; source: 'sheet' | 'app'; by?: string }
  | { type: 'irregular_changed'; companyId: string; date: string }
  | { type: 'call_incoming'; accountId: string; call: LiveCall }
  | { type: 'call_state'; accountId: string; call: LiveCall };

// --- Cong ty -> admin -> Zalo -> nhan vien ---
export type Role = 'owner' | 'admin' | 'staff';
export interface Me {
  id: string;
  username: string;
  display_name: string;
  role: Role;
  company: { id: string; name: string } | null;
  can_report: boolean;
  accounts: { id: string; can_send: boolean }[];
}
export interface AdminUser {
  id: string;
  company_id: string | null;
  username: string;
  display_name: string | null;
  role: Role;
  active: boolean;
  can_report: boolean;
  created_at: number;
  last_login: number | null;
  zalo: { account_id: string; can_send: boolean }[];
}
export interface Company { id: string; name: string; created_at: number; accounts: { id: string; display_name: string | null }[]; users: number }
export interface AuditEntry {
  id: number; ts: number; company_id: string | null; user_id: string | null; user_name: string | null;
  action: string; account_id: string | null; target: string | null; detail: any;
}

// --- Lich phong + ca bat quy tac ---
export interface CalendarStatus {
  spreadsheet_id: string | null; link: string | null; last_sync: number | null; last_error: string | null;
  service_account: { configured: boolean; email: string | null };
}
export interface CalendarRoom { room: string; slots: { slot: number; label: string; start: number | null; end: number | null }[] }
export interface CalendarAccount {
  id: string; name: string | null; can_edit: boolean;
  calendar: CalendarStatus; rooms: CalendarRoom[];
  days: Record<string, Record<string, string[]>>; // date -> room -> [status theo ca]
}
export type PayStatus = 'hold' | 'deposit' | 'paid' | 'cancelled';
export interface IrregularShift {
  id: string; account_id: string; date: string; room: string; start: string; end: string; overnight: boolean;
  customer: string | null; phone: string | null; price: number | null; deposit: number | null;
  pay_status: PayStatus; pay_label: string; note: string | null;
  created_by: string; created_by_name: string | null; updated_by_name: string | null;
  created_at: number; updated_at: number; warnings: string[];
}
export interface CalendarResp {
  from: string; to: string; accounts: CalendarAccount[];
  places: { id: string; name: string | null; rooms: string[] }[];
  irregular: IrregularShift[]; pay_status: Record<PayStatus, string>;
}
export interface IrregularReport {
  items: IrregularShift[];
  totals: { count: number; revenue: number; deposit: number; paid: number; unpaid: number };
}

// Cuoc goi that qua backend (WebRTC <-> Zalo)
export interface LiveCall {
  id: string; accountId: string; direction: 'incoming' | 'outgoing'; video: boolean;
  state: 'ringing' | 'connecting' | 'active' | 'ended';
  peerId: string; peerName: string | null; threadId: string; handledBy: string | null;
  startedAt: number; answeredAt: number | null; endedAt: number | null; reason: string | null;
}

// Tim kiem kieu Zalo
export type SearchFilter = 'link' | 'file' | null;
export interface SearchContact { id: string; type: 'user' | 'group'; name: string | null; avatar: string | null; stranger?: boolean }
export interface SearchAll {
  q: string; accentInsensitive: boolean;
  contacts: SearchContact[]; groups: SearchContact[];
  messages: { total: number; threads: number; items: { thread: SearchContact; count: number; message: Message }[] };
}
