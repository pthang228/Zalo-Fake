// Gui tin kieu Zalo: bong bong hien ngay, viec gui chay ngam. Loi thi bong bong o lai, cham de gui lai.
import type { ApiClient } from '../api/client';
import type { Message, MessageQuote, Outgoing, UploadAsset } from '../types';
import { preview } from '../format';
import { reloadThreads, touchThread } from '../state/threads';
import { addLocal, keyOf, markFailed, markSent } from './store';
import { setProgress } from './progress';
import { shrink } from './shrink';

export interface SendTo { accId: string; threadId: string; threadType: 'user' | 'group' }

const ALBUM = 15; // so anh toi da 1 lan gui
const LABEL = { image: '[Hình ảnh]', video: '[Video]', file: '[Tệp]', voice: '[Tin nhắn thoại]', sticker: '[Sticker]' };

let api: ApiClient | null = null;
export const setOutboxApi = (a: ApiClient | null) => { api = a; }; // luon gui qua dia chi may chu dang dung (Wi-Fi / tunnel)

// ---------- Bong bong tam ----------
let seq = 0;
function draft(to: SendTo, out: Outgoing, quote: MessageQuote | null): Message {
  const localId = `gui-${Date.now()}-${++seq}`;
  const base = {
    account_id: to.accId, id: localId, localId, thread_id: to.threadId, thread_type: to.threadType, sender_id: to.accId, sender_name: null,
    ts: Date.now(), is_self: true, quote, state: 'sending' as const, out,
  };
  if (out.kind === 'text') return { ...base, content: out.text, msg_type: 'text', attachments: null };
  const content = LABEL[out.kind];
  if (out.kind === 'sticker') return { ...base, content, msg_type: 'sticker', attachments: { thumb: out.url } };
  const { uri, name, width, height, size } = out.asset;
  switch (out.kind) {
    case 'image': return { ...base, content, msg_type: 'chat.photo', attachments: { type: 'photo', thumb: uri, href: uri, width, height } };
    case 'video': return { ...base, content, msg_type: 'chat.video', attachments: { type: 'video', href: uri, params: { video_width: width, video_height: height } } };
    case 'voice': return { ...base, content, msg_type: 'chat.voice', attachments: { href: uri } };
    default: return { ...base, content: name, msg_type: 'share.file', attachments: { title: name, href: uri, fileSize: size } };
  }
}

// ---------- Hang gui ----------
// Moi hoi thoai 2 hang: chu / sticker di truoc, khong phai cho anh / video dang tai len. Trong 1 hang thi dung thu tu bam gui.
const lanes = new Map<string, Promise<void>>();
function queue(lane: string, job: () => Promise<void>) {
  const run = (lanes.get(lane) ?? Promise.resolve()).then(job);
  lanes.set(lane, run);
  run.finally(() => { if (lanes.get(lane) === run) lanes.delete(lane); });
}

async function post(to: SendTo, items: Outgoing[], assets: UploadAsset[], onProgress: (part: number) => void): Promise<string[] | undefined> {
  if (!api) throw new Error('Chưa kết nối máy chủ');
  const { accId, threadId, threadType } = to; const a = items[0];
  switch (a.kind) {
    case 'text': return (await api.sendMessage(accId, { threadId, threadType, text: a.text, replyToMsgId: a.replyTo })).msgIds;
    case 'sticker': return (await api.sendSticker(accId, { ...a.sticker, threadId, threadType })).msgIds;
    case 'voice': await api.sendVoice(accId, { ...a.asset, threadId, threadType }); return undefined;
    default: await api.sendMedia(accId, { assets, kind: a.kind, threadId, threadType }, onProgress); return undefined;
  }
}

function dispatch(to: SendTo, temps: Message[]) {
  const key = keyOf(to.accId, to.threadId);
  for (let i = 0; i < temps.length;) {
    const { kind } = temps[i].out!;
    let n = 1;
    if (kind === 'image') while (n < ALBUM && temps[i + n]?.out?.kind === 'image') n++; // anh lien nhau -> 1 album
    const batch = temps.slice(i, i + n); i += n;
    const ids = batch.map((m) => m.localId!);
    const outs = batch.map((m) => m.out!);
    // Thu nho anh ngay ca khi con dang cho toi luot gui
    const ready = Promise.all(outs.flatMap((o) => ('asset' in o ? [o.kind === 'image' ? shrink(o.asset) : o.asset] : [])));
    queue(`${key}:${kind === 'text' || kind === 'sticker' ? 'chu' : 'file'}`, async () => {
      try { markSent(key, ids, await post(to, outs, await ready, (part) => setProgress(ids, part))); }
      catch (e: any) {
        const why = String(e?.message || '');
        markFailed(key, ids, !why || /network|fetch/i.test(why) ? 'Không kết nối được máy chủ' : why);
        reloadThreads(); // dong hoi thoai ve lai tin that cuoi cung
      } finally { setProgress(ids, null); }
    });
  }
}

export function sendNow(to: SendTo, items: Outgoing[], quote: MessageQuote | null = null) {
  const temps = items.map((out) => draft(to, out, quote));
  if (!temps.length) return;
  addLocal(keyOf(to.accId, to.threadId), temps);
  touchThread(to.accId, to.threadId, temps[temps.length - 1].content);
  dispatch(to, temps);
}

export function resend(to: SendTo, failed: Message[]) {
  const again = failed.map((m): Message => ({ ...m, state: 'sending', ts: Date.now(), at: undefined, error: undefined }));
  addLocal(keyOf(to.accId, to.threadId), again);
  dispatch(to, again);
}

// Khung trich dan hien ngay tren bong bong dang gui
export function quoteOf(m: Message, thumb: string | null): MessageQuote {
  return { msgId: m.id, cliMsgId: null, ownerId: m.sender_id, isSelf: m.is_self, sender: m.sender_name, text: (preview(m.content) || '[đính kèm]').slice(0, 300), thumb, ts: m.ts };
}
