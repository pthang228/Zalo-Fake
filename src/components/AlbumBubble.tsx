import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Message } from '../types';
import { colors } from '../theme';
import { isLink } from '../chat/media';
import { rowKey } from '../chat/messageList';
import { ForwardButton } from './QuickActions';
import { Uploading } from './Uploading';

const pickUrl = (...v: any[]): string | null => v.find(isLink) || null;

// Anh nho (xem trong khung chat)
export function imgOf(m: Message): string | null {
  const a = m.attachments;
  if (!a) return null;
  return pickUrl(a.thumb, a.thumbUrl, a.href, a.url, a.normalUrl, a.hdUrl);
}
// Anh net (xem toan man hinh)
export function fullOf(m: Message): string | null {
  const a = m.attachments;
  if (!a) return null;
  return pickUrl(a.hdUrl, a.href, a.normalUrl, a.url, a.thumb);
}

// Hien nhieu anh cung luc thanh 1 luoi (album). onForward: nut chuyen tiep CA album. onFailed: cham anh chua gui duoc
export function AlbumBubble({ items, self, onOpenImage, onLongPress, onForward, onFailed }: {
  items: Message[]; self: boolean; onOpenImage: (m: Message) => void; onLongPress?: (m: Message) => void; onForward?: () => void; onFailed?: () => void;
}) {
  const urls = items.map((m) => ({ m, thumb: imgOf(m) })).filter((u) => u.thumb);
  const n = urls.length;
  // 2 anh -> 2 cot; 3+ -> 3 cot
  const cols = n === 2 ? 2 : 3;
  const cellW = cols === 2 ? '49%' : '32.5%';
  const quick = onForward && !items.some((m) => m.state) ? <ForwardButton onPress={onForward} /> : null;

  return (
    <View style={[styles.row, self ? styles.self : styles.other]}>
      {self ? quick : null}
      <View style={styles.wrap}>
        <View style={styles.grid}>
          {urls.map((u) => (
            <Pressable
              key={rowKey(u.m)}
              style={[styles.cell, { width: cellW as any }]}
              onPress={() => (u.m.state === 'failed' ? onFailed?.() : onOpenImage(u.m))}
              onLongPress={() => onLongPress?.(u.m)}
            >
              <Image source={{ uri: u.thumb! }} style={styles.img} contentFit="cover" cachePolicy="memory-disk" />
              {u.m.state === 'sending' || u.m.state === 'failed' ? (
                <View style={styles.cover}>
                  {u.m.state === 'failed' ? <Ionicons name="alert-circle" size={26} color={colors.danger} /> : <Uploading id={u.m.localId} />}
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>
      </View>
      {!self ? quick : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', maxWidth: '92%', marginVertical: 3, paddingHorizontal: 10 },
  wrap: { flexShrink: 1, width: 280 },
  self: { alignSelf: 'flex-end' },
  other: { alignSelf: 'flex-start' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  cell: { aspectRatio: 1, marginBottom: 3 },
  img: { width: '100%', height: '100%', borderRadius: 6, backgroundColor: colors.bgMuted },
  cover: { ...StyleSheet.absoluteFillObject, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.25)' },
});
