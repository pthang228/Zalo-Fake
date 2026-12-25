// Sticker theo tu khoa. Da tim 1 lan thi giu lai (ca tren may) -> mo bang sticker / go "cam on" la hien ngay, khong cho may chu.
import type { ApiClient } from '../api/client';
import { readDisk, writeDisk } from '../state/disk';
import type { Sticker } from '../types';

const FILE = 'stickers.json';
const WORDS = 12;             // so tu khoa giu lai
const OLD = 7 * 86400000;     // qua 1 tuan thi hoi lai ngam cho lan sau
type Saved = Record<string, { at: number; list: Sticker[] }>;
let saved: Saved | null = null;
const all = (): Saved => (saved ??= readDisk<Saved>(FILE) ?? {});

export async function findStickers(api: ApiClient, accId: string, text: string): Promise<Sticker[]> {
  const word = text.trim().toLowerCase() || 'cười';
  const hit = all()[word];
  const ask = async () => {
    const list = (await api.searchStickers(accId, word)).filter((s) => s.url);
    if (list.length) {
      const rest = Object.entries(all()).filter(([w]) => w !== word).slice(0, WORDS - 1);
      saved = Object.fromEntries([[word, { at: Date.now(), list }], ...rest]);
      writeDisk(FILE, saved);
    }
    return list;
  };
  if (!hit) return ask();
  if (Date.now() - hit.at > OLD) ask().catch(() => {});
  return hit.list;
}

// "cảm ơn", "cám ơnn", "cam on", "thanks", "tks" dung thanh tu rieng trong cau
export const isThanks = (text: string) => /(^|[^a-zà-ỹ])(c[aáảã]m\s*[oơ]n+|thanks?|tks)(?![a-zà-ỹ])/.test(text.normalize('NFC').toLowerCase());
