// Du lieu tam giu tren may (thu muc cache cua app). Doc DONG BO -> man hinh co du lieu ngay o lan ve dau tien,
// khong nhay tu trong sang co. Ban web khong co file -> coi nhu chua luu gi.
import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

let dir: Directory | null = null;
const folder = () => (dir ??= new Directory(Paths.cache, 'zalofake'));
const none = Platform.OS === 'web';

export function readDisk<T>(name: string): T | null {
  if (none) return null;
  try {
    const f = new File(folder(), name);
    return f.exists ? JSON.parse(f.textSync()) : null;
  } catch { return null; } // file ghi do (app bi tat giua chung) -> coi nhu chua co
}

// Chu co dau doi sang \uXXXX: doc lai dung du he dieu hanh doan bang ma nao
const ascii = (s: string) => s.replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

export function writeDisk(name: string, value: unknown) {
  if (none) return;
  try {
    if (!folder().exists) folder().create({ intermediates: true, idempotent: true });
    new File(folder(), name).write(ascii(JSON.stringify(value)));
  } catch { /* het cho trong... -> lan sau tai tu may chu */ }
}

// Dang xuat: khong de lai ten khach va tin nhan tren may
export function clearDisk() {
  if (none) return;
  try { if (folder().exists) folder().delete(); } catch { /* */ }
}

// Ban sao anh / video / tep da chon de gui: thu vien de lai trong cache, khong tu don -> app phinh dan. Giu 3 ngay de con gui lai duoc
export function sweepPicked() {
  if (none) return;
  for (const name of ['ImagePicker', 'ImageManipulator', 'DocumentPicker']) {
    try {
      const d = new Directory(Paths.cache, name);
      if (!d.exists) continue;
      for (const f of d.list().slice(0, 300)) if (Date.now() - (f instanceof File ? f.modificationTime ?? 0 : Date.now()) > 3 * 86400000) f.delete();
    } catch { /* */ }
  }
}

// Xoa cac file ma drop(ten) = true. Hoi lan luot tu file moi nhat
export function pruneDisk(drop: (name: string) => boolean) {
  if (none) return;
  try {
    if (!folder().exists) return;
    folder().list().filter((f): f is File => f instanceof File).map((f) => ({ f, at: f.modificationTime ?? 0 }))
      .sort((a, b) => b.at - a.at).forEach(({ f }) => { if (drop(f.name)) f.delete(); });
  } catch { /* */ }
}
