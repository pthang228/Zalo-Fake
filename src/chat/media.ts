// Doc anh / video / file / ghi am trong 1 tin. Khong dinh toi giao dien.
import type { Message } from '../types';

// Link tren mang, hoac file tren may (tin dang gui tu app)
export const isLink = (v: unknown): v is string => typeof v === 'string' && /^(https?|file|content|blob|data):/.test(v);

function parseParams(a: any): any {
  if (!a?.params) return {};
  if (typeof a.params === 'object') return a.params;
  try { return JSON.parse(a.params); } catch { return {}; }
}

// Xac dinh media cua tin nhan
export function mediaOf(m: Message): {
  kind: 'image' | 'video' | 'sticker' | 'voice' | 'file' | null; display: string | null; play: string | null;
  fileName?: string; ext?: string; size?: number; duration?: number; ratio?: number;
} {
  const a = m.attachments;
  const t = (m.msg_type || '').toLowerCase();
  const p = parseParams(a);
  const isSticker = t.includes('sticker');
  const isVideo = t.includes('video') || a?.type === 'video';
  const isVoice = t.includes('voice') || t.includes('audio');
  const isImage = t.includes('photo') || t.includes('image') || t.includes('gif') || a?.type === 'photo';
  const pick = (...vals: any[]) => vals.find(isLink) || null;
  const full = a ? pick(a.href, a.hdUrl, a.normalUrl, a.url, a.fileUrl, a.thumb) : null;
  // File video (.mp4/.mov...) do zca-js gui video thanh share.file -> van hien nhu video
  const nameForExt = a?.title || a?.fileName || full || '';
  const isVideoFile = /\.(mp4|mov|avi|mkv|webm|m4v|3gp)(\?|$)/i.test(nameForExt);
  const isFile = !isVideoFile && (t.includes('file') || (!!a && !!full && !isImage && !isVideo && !isVoice && !isSticker && (!!a.title || !!a.fileName || !!a.fileExt)));

  if (!a && !isVideo && !isImage && !isSticker && !isVoice) return { kind: null, display: null, play: null };
  if (t.includes('recommended')) return { kind: null, display: null, play: null }; // danh thiep: ve rieng

  if (isSticker) return { kind: 'sticker', display: a ? pick(a.thumb, a.href, a.url) : null, play: null };
  if (isVoice) return { kind: 'voice', display: null, play: full };
  if (isVideo || isVideoFile) {
    const vthumb = a ? pick(a.thumb, a.thumbUrl) : null;
    const w = Number(p.video_width || p.width); const h = Number(p.video_height || p.height);
    return { kind: 'video', display: vthumb, play: full, duration: Number(p.duration) || undefined, ratio: w && h ? w / h : undefined };
  }
  if (isFile) {
    const name = String(a?.title || a?.fileName || 'Tệp đính kèm').replace(/^\[File\]\s*/i, '');
    const ext = String(a?.fileExt || p.fileExt || (name.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? '')).toLowerCase();
    return { kind: 'file', display: null, play: full, fileName: name, ext, size: Number(a?.fileSize || p.fileSize) || undefined };
  }
  const imgThumb = a ? pick(a.thumb, a.thumbUrl, a.href, a.url, a.normalUrl, a.hdUrl) : null;
  const w = Number(a?.width || p.width); const h = Number(a?.height || p.height);
  if (isImage || imgThumb) return { kind: 'image', display: imgThumb, play: full || imgThumb, ratio: w && h ? w / h : undefined };
  return { kind: null, display: null, play: null };
}
