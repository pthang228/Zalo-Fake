import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';
import { REACTION_OPTIONS } from '../reactions';
import { Message } from '../types';

export type SheetAction = { key: string; icon: any; label: string; color: string; onPress: () => void; badge?: string };

// Menu nhan giu tin nhan kieu Zalo: xem truoc tin + hang cam xuc + luoi chuc nang 4 cot
export function MessageActionSheet({ message, preview, actions, onClose, onReact }: {
  message: Message | null;
  preview?: string;           // noi dung hien o bong bong xem truoc
  actions: SheetAction[];
  onClose: () => void;
  onReact?: (iconName: string) => void; // undefined: khong tha cam xuc duoc (chi xem / tin thu hoi)
}) {
  const insets = useSafeAreaInsets();
  if (!message) return null;
  const self = message.is_self;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, { paddingBottom: insets.bottom + 12 }]} onPress={onClose}>
        <ScrollView contentContainerStyle={styles.scroll} bounces={false} keyboardShouldPersistTaps="handled">
          {/* Xem truoc tin dang chon */}
          <View style={[styles.previewWrap, self ? styles.right : styles.left]}>
            <View style={[styles.preview, self ? styles.previewSelf : styles.previewOther]}>
              <Text style={styles.previewText} numberOfLines={6}>{preview || message.content || '[đính kèm]'}</Text>
              <Text style={styles.previewTime}>{new Date(message.ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</Text>
            </View>
          </View>

          {onReact ? (
            <Pressable style={styles.reactRow} onPress={(e) => e.stopPropagation()}>
              {REACTION_OPTIONS.map((r) => (
                <Pressable key={r.name} style={({ pressed }) => [styles.reactBtn, pressed && { transform: [{ scale: 1.25 }] }]} onPress={() => onReact(r.name)}>
                  <Text style={styles.reactEmoji}>{r.emoji}</Text>
                </Pressable>
              ))}
            </Pressable>
          ) : null}

          <Pressable style={styles.grid} onPress={(e) => e.stopPropagation()}>
            {actions.map((a) => (
              <Pressable key={a.key} style={({ pressed }) => [styles.cell, pressed && styles.cellPressed]} onPress={a.onPress}>
                <View>
                  <Ionicons name={a.icon} size={28} color={a.color} />
                  {a.badge ? <Text style={styles.badge}>{a.badge}</Text> : null}
                </View>
                <Text style={styles.cellLabel} numberOfLines={2}>{a.label}</Text>
              </Pressable>
            ))}
          </Pressable>
        </ScrollView>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(10,20,35,0.55)' },
  scroll: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: 12, paddingTop: 60 },
  previewWrap: { marginBottom: 10 },
  left: { alignItems: 'flex-start' },
  right: { alignItems: 'flex-end' },
  preview: { maxWidth: '85%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  previewSelf: { backgroundColor: colors.bubbleSelf },
  previewOther: { backgroundColor: colors.bg },
  previewText: { fontSize: 16, color: colors.text, lineHeight: 22 },
  previewTime: { fontSize: 11.5, color: colors.textLight, marginTop: 4 },
  reactRow: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: colors.bg, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 8, marginBottom: 10 },
  reactBtn: { padding: 4 },
  reactEmoji: { fontSize: 32 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: colors.bg, borderRadius: 18, paddingVertical: 8 },
  cell: { width: '25%', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 2, borderRadius: 12 },
  cellPressed: { backgroundColor: colors.bgMuted },
  cellLabel: { fontSize: 13, color: colors.text, marginTop: 6, textAlign: 'center', lineHeight: 17 },
  badge: { position: 'absolute', top: -8, right: -26, backgroundColor: '#22C55E', color: '#fff', fontSize: 9, fontWeight: '800', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 8, overflow: 'hidden' },
});
