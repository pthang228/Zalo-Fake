import React, { memo, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import type { ApiClient } from '../api/client';
import { findStickers, isThanks } from '../chat/stickers';
import { colors } from '../theme';
import type { Sticker } from '../types';
import { useShortcuts } from './Shortcuts';

// Dang go / vua gui cau "cam on" -> vai sticker hien ngay tren o nhap, cham la gui (nhu Zalo). App khong tu gui.
// Sticker nam trong phim tat co ten "Cam on" dung truoc, roi toi sticker Zalo tim duoc.
export const StickerHint = memo(function StickerHint({ api, accId, onPick, onClose }: {
  api: ApiClient; accId: string; onPick: (s: Sticker) => void; onClose: () => void;
}) {
  const { list: shortcuts } = useShortcuts(true);
  const [zalo, setZalo] = useState<Sticker[]>([]);
  useEffect(() => {
    let on = true;
    findStickers(api, accId, 'cảm ơn').then((l) => { if (on) setZalo(l); }).catch(() => {});
    return () => { on = false; };
  }, [api, accId]);

  const data = useMemo(() => {
    const own = (shortcuts ?? []).filter((sc) => isThanks(sc.name)).flatMap((sc) => sc.items)
      .flatMap((it): Sticker[] => (it.kind === 'sticker' ? [{ stickerId: it.stickerId!, cateId: it.cateId!, type: it.type!, url: it.thumb ?? null }] : []));
    const byId = new Map([...zalo, ...own].map((s) => [s.stickerId, s]));
    return [...new Set([...own, ...zalo].map((s) => s.stickerId))].slice(0, 30).map((id) => byId.get(id)!);
  }, [shortcuts, zalo]);

  if (!data.length) return null;
  return (
    <View style={styles.box}>
      <FlatList
        horizontal
        data={data}
        keyExtractor={(s) => String(s.stickerId)}
        keyboardShouldPersistTaps="always" // dang mo ban phim: cham la gui luon, khong mat 1 lan de dong ban phim
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <Pressable onPress={() => onPick(item)} style={({ pressed }) => [styles.cell, pressed && styles.pressed]}>
            <Image source={{ uri: item.url! }} style={styles.sticker} contentFit="contain" cachePolicy="memory-disk" />
          </Pressable>
        )}
      />
      <Pressable onPress={onClose} hitSlop={8} style={styles.close}><Ionicons name="close" size={20} color={colors.textMuted} /></Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  list: { paddingHorizontal: 6, paddingVertical: 4 },
  cell: { width: 78, height: 78, padding: 5, borderRadius: 10 },
  pressed: { backgroundColor: colors.bgMuted },
  sticker: { width: '100%', height: '100%' },
  close: { width: 36, height: 78, alignItems: 'center', justifyContent: 'center' },
});
