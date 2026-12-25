// Anh / video dang tai len duoc bao nhieu phan tram. De rieng: moi lan nhich chi ve lai con so, khong dung toi danh sach tin.
import { useSyncExternalStore } from 'react';

const percent = new Map<string, number>();
const watchers = new Set<() => void>();
const subscribe = (fn: () => void) => { watchers.add(fn); return () => { watchers.delete(fn); }; };

export function setProgress(localIds: string[], part: number | null) { // null: xong / loi
  const p = part === null ? null : Math.floor(part * 100);
  if (p !== null && percent.get(localIds[0]) === p) return;
  localIds.forEach((id) => (p === null ? percent.delete(id) : percent.set(id, p)));
  watchers.forEach((fn) => fn());
}
export function useProgress(localId?: string): number {
  const get = () => percent.get(localId ?? '') ?? 0;
  return useSyncExternalStore(subscribe, get, get);
}
