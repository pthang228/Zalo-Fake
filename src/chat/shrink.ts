// Anh truoc khi tai len: thu ve co vua du net roi nen JPEG, nhu Zalo lam (Zalo thuong gui 2000-2560px).
// Anh may doi moi 12-24 trieu diem, gui nguyen thi rat lau. Anh HEIC cua iPhone gui nguyen thi Zalo coi la 1 tep, khong phai anh.
import type { UploadAsset } from '../types';

const MAX_PIXELS = 2560 * 1920;
const LIGHT = 1.2e6; // da nhe san (byte) thi gui nguyen, khoi nen them lan nua

// Moi luc 2 anh: giai ma 1 anh 24 trieu diem ton gan 100 MB bo nho
let free = 2;
const line: (() => void)[] = [];
async function inTurn<T>(job: () => Promise<T>): Promise<T> {
  if (free) free--; else await new Promise<void>((go) => { line.push(go); });
  try { return await job(); }
  finally { const next = line.shift(); if (next) next(); else free++; }
}

export async function shrink(a: UploadAsset): Promise<UploadAsset> {
  const { width = 0, height = 0 } = a;
  const scale = width && height ? Math.sqrt(MAX_PIXELS / (width * height)) : 1;
  if (/gif/.test(a.mime)) return a; // anh dong
  if (/jpe?g|png|webp/.test(a.mime) && scale >= 1 && a.size && a.size <= LIGHT) return a;
  return inTurn(async () => {
    try {
      const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
      const work = ImageManipulator.manipulate(a.uri);
      if (scale < 1) work.resize({ width: Math.round(width * scale) });
      const image = await work.renderAsync();
      const r = await image.saveAsync({ compress: /png/.test(a.mime) ? 0.9 : 0.8, format: SaveFormat.JPEG });
      image.release(); work.release();
      return { uri: r.uri, name: `${a.name.replace(/\.\w+$/, '')}.jpg`, mime: 'image/jpeg', width: r.width, height: r.height };
    } catch { return a; } // khong thu duoc thi gui ban goc
  });
}
