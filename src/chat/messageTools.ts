// Cong cu cho menu nhan giu tin: sao chep, ghim, an tin (xoa o may nay), nhac hen, doc, dich, chi tiet.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import * as Speech from 'expo-speech';
import * as Notifications from 'expo-notifications';
import { Linking } from 'react-native';
import { Message } from '../types';

const urlOf = (m: Message): string | null => {
  const a: any = m.attachments || {};
  const u = [a.origHref, a.href, a.hdUrl, a.normalUrl, a.url, a.fileUrl].find((x) => typeof x === 'string' && /^https?:\/\//.test(x));
  return u || null;
};

// Chu cua tin (de sao chep / doc / dich). Tin anh / file: tra ve link.
export function textOf(m: Message): string {
  const c = (m.content || '').trim();
  if (c && !/^\[(đính kèm|hình ảnh|ảnh|video|file|sticker)\]$/i.test(c)) return c;
  return urlOf(m) || c;
}
export function hasRealText(m: Message) {
  return !!(m.content || '').trim() && m.msg_type !== 'recalled';
}

export async function copyMessages(ms: Message[]) {
  const txt = ms.map(textOf).filter(Boolean).join('\n');
  if (!txt) return false;
  await Clipboard.setStringAsync(txt);
  return true;
}

// --- Ghim (luu tren may nay, theo tung hoi thoai) ---
export type Pin = { id: string; text: string; ts: number; sender: string };
const pinKey = (acc: string, thread: string) => `zf:pins:${acc}:${thread}`;
export async function loadPins(acc: string, thread: string): Promise<Pin[]> {
  try { return JSON.parse((await AsyncStorage.getItem(pinKey(acc, thread))) || '[]'); } catch { return []; }
}
export async function savePins(acc: string, thread: string, pins: Pin[]) {
  await AsyncStorage.setItem(pinKey(acc, thread), JSON.stringify(pins.slice(0, 10)));
}

// --- Xoa o may nay (an tin, khong anh huong Zalo that) ---
const hideKey = (acc: string) => `zf:hidden:${acc}`;
export async function loadHidden(acc: string): Promise<Set<string>> {
  try { return new Set(JSON.parse((await AsyncStorage.getItem(hideKey(acc))) || '[]')); } catch { return new Set(); }
}
export async function saveHidden(acc: string, ids: Set<string>) {
  await AsyncStorage.setItem(hideKey(acc), JSON.stringify([...ids].slice(-5000)));
}

// --- Nhac hen: thong bao tren may sau mot khoang thoi gian ---
export async function remindAt(date: Date, who: string, m: Message) {
  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') {
    const r = await Notifications.requestPermissionsAsync();
    if (r.status !== 'granted') throw new Error('Chưa cho phép thông báo. Vào Cài đặt → ZaloFake → Thông báo.');
  }
  await Notifications.scheduleNotificationAsync({
    content: { title: `Nhắc hẹn · ${who}`, body: textOf(m).slice(0, 180) || 'Tin nhắn đã đặt nhắc hẹn', sound: 'default' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date },
  });
}

export function speak(m: Message) {
  Speech.stop();
  Speech.speak(textOf(m), { language: 'vi-VN', rate: 1.0 });
}

export function translate(m: Message) {
  Linking.openURL(`https://translate.google.com/?sl=auto&tl=vi&op=translate&text=${encodeURIComponent(textOf(m).slice(0, 4000))}`);
}

export function detailText(m: Message, threadName?: string | null) {
  const d = new Date(m.ts);
  const lines = [
    `Người gửi: ${m.is_self ? 'Bạn (Zalo này)' : m.sender_name || m.sender_id || '—'}`,
    (m as any).sent_by_name ? `Gửi từ app bởi: ${(m as any).sent_by_name}` : '',
    `Thời gian: ${d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })} ${d.toLocaleDateString('vi-VN')}`,
    `Loại: ${m.msg_type || 'văn bản'}`,
    threadName ? `Hội thoại: ${threadName}` : '',
    `Mã tin: ${m.id}`,
  ];
  return lines.filter(Boolean).join('\n');
}
