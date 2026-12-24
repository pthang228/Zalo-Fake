import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import * as VideoThumbnails from 'expo-video-thumbnails';

// Cache toan cuc: moi video chi tao anh thu nho 1 LAN (khong lam lai khi cuon)
const thumbCache = new Map<string, string>();
const failed = new Set<string>();

// Tao anh nho phai tai 1 doan video roi giai ma -> moi luc chi lam MAX cai, khong lam ca chuc cai cung luc.
// Lay cai xin sau cung truoc: chat mo ra o cuoi danh sach nen tin moi nhat la tin dang nhin thay.
const MAX = 3;
let running = 0;
const waiting: { url: string; show: (uri: string) => void }[] = [];
async function work() {
  if (running >= MAX) return;
  running++;
  for (let job = waiting.pop(); job; job = waiting.pop()) {
    const { url, show } = job;
    if (!thumbCache.has(url) && !failed.has(url)) {
      const tooSlow = new Promise<never>((_, reject) => { setTimeout(() => reject(new Error('qua lau')), 15000); });
      try { thumbCache.set(url, (await Promise.race([VideoThumbnails.getThumbnailAsync(url, { time: 800, quality: 0.5 }), tooSlow])).uri); }
      catch { failed.add(url); /* de nen toi */ }
    }
    const uri = thumbCache.get(url);
    if (uri) show(uri);
  }
  running--;
}

// Tao anh thu nhỏ tu video (cho video khong co thumbnail san, vd share.file)
export function VideoThumb({ url, style }: { url: string | null; style?: any }) {
  const [thumb, setThumb] = useState<string | null>(url ? thumbCache.get(url) || null : null);

  useEffect(() => {
    if (!url || failed.has(url)) return;
    const done = thumbCache.get(url);
    if (done) { setThumb(done); return; }
    const job = { url, show: setThumb };
    waiting.push(job); work();
    // Cuon qua / roi man chat ma chua toi luot thi thoi
    return () => { const i = waiting.indexOf(job); if (i >= 0) waiting.splice(i, 1); };
  }, [url]);

  if (thumb) return <Image source={{ uri: thumb }} style={style} contentFit="cover" transition={150} />;
  return <View style={[style, styles.dark]} />;
}

const styles = StyleSheet.create({
  dark: { backgroundColor: '#2A3942', alignItems: 'center', justifyContent: 'center' },
});
