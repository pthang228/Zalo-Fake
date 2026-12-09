// To dam tu khoa trong chu, so khop KHONG DAU giong Zalo ("ban" -> "bạn", "bằng").
import React from 'react';
import { StyleProp, Text, TextStyle } from 'react-native';
import { colors } from '../theme';

const foldChar = (c: string) => c.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase();
export const fold = (s: string) => Array.from(s || '').map(foldChar).join('');

// Vi tri khop dau tien trong chu goc (tinh theo ky tu goc)
export function findMatch(text: string, q: string): [number, number] | null {
  const fq = fold(q.trim());
  if (!fq) return null;
  const chars = Array.from(text || '');
  let folded = ''; const map: number[] = [];
  chars.forEach((c, i) => { const f = foldChar(c); for (let k = 0; k < f.length; k++) { folded += f[k]; map.push(i); } });
  const at = folded.indexOf(fq);
  if (at < 0) return null;
  const start = map[at]; const end = map[at + fq.length - 1] + 1;
  // tra ve vi tri theo don vi UTF-16 de cat chuoi
  const pre = chars.slice(0, start).join('').length;
  return [pre, pre + chars.slice(start, end).join('').length];
}

// Cat doan quanh tu khoa de hien tren 1-2 dong
export function snippetAround(text: string, q: string, before = 18) {
  const t = (text || '').replace(/\s+/g, ' ').trim();
  const m = findMatch(t, q);
  if (!m || m[0] <= before) return t;
  return '…' + t.slice(m[0] - before);
}

export function Highlight({ text, q, style, numberOfLines, color = colors.primary }: { text: string; q: string; style?: StyleProp<TextStyle>; numberOfLines?: number; color?: string }) {
  const parts: { s: string; on: boolean }[] = [];
  let rest = text || ''; let guard = 0;
  while (rest && guard++ < 20) {
    const m = findMatch(rest, q);
    if (!m) { parts.push({ s: rest, on: false }); break; }
    if (m[0] > 0) parts.push({ s: rest.slice(0, m[0]), on: false });
    parts.push({ s: rest.slice(m[0], m[1]), on: true });
    rest = rest.slice(m[1]);
  }
  return (
    <Text style={style} numberOfLines={numberOfLines}>
      {parts.map((p, i) => (p.on ? <Text key={i} style={{ color }}>{p.s}</Text> : p.s))}
    </Text>
  );
}
