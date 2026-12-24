// To dam tu khoa trong chu, so khop KHONG DAU giong Zalo ("ban" -> "bạn", "bằng").
import React, { memo } from 'react';
import { StyleProp, Text, TextStyle } from 'react-native';
import { colors } from '../theme';
import { fold, foldChar } from './fold';

// Cac doan khop [dau, cuoi) trong chu goc, tinh theo don vi UTF-16 de cat chuoi. Bo dau 1 lan cho ca doan chu.
function findMatches(text: string, q: string, max: number): [number, number][] {
  const fq = fold(q.trim());
  if (!fq || !text) return [];
  let folded = ''; let pos = 0;
  const at: number[] = []; // at[i] = vi tri trong chu goc cua ky tu da sinh ra folded[i]
  for (const c of text) {
    const f = foldChar(c);
    for (let k = 0; k < f.length; k++) at.push(pos);
    folded += f; pos += c.length;
  }
  at.push(pos);
  const out: [number, number][] = [];
  for (let i = folded.indexOf(fq); i >= 0 && out.length < max;) {
    let end = i + fq.length;
    while (end < folded.length && at[end] === at[end - 1]) end++; // khong cat giua 1 ky tu
    out.push([at[i], at[end]]);
    i = folded.indexOf(fq, end);
  }
  return out;
}

// Cat doan quanh tu khoa, du de hien 1-2 dong (tin dai vai nghin chu khong can to dam het)
export function snippetAround(text: string, q: string, before = 18, length = 240) {
  const t = (text || '').replace(/\s+/g, ' ').trim();
  const m = findMatches(t, q, 1)[0];
  if (!m || m[0] <= before) return t.slice(0, length);
  return '…' + t.slice(m[0] - before, m[0] - before + length);
}

export const Highlight = memo(function Highlight({ text, q, style, numberOfLines, color = colors.primary }: { text: string; q: string; style?: StyleProp<TextStyle>; numberOfLines?: number; color?: string }) {
  const parts: React.ReactNode[] = [];
  let from = 0;
  for (const [a, b] of findMatches(text, q, 20)) {
    if (a > from) parts.push(text.slice(from, a));
    parts.push(<Text key={a} style={{ color }}>{text.slice(a, b)}</Text>);
    from = b;
  }
  if (from < (text || '').length) parts.push(text.slice(from));
  return <Text style={style} numberOfLines={numberOfLines}>{parts}</Text>;
});
