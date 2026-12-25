import React, { memo } from 'react';
import { StyleSheet, Text, TouchableHighlight, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Thread } from '../types';
import { Avatar } from './Avatar';
import { colors } from '../theme';
import { dm, hm, preview, sameDay } from '../format';

export function timeLabel(ts: number, now: number) {
  if (!ts) return '';
  const min = Math.floor((now - ts) / 60000);
  if (min < 1) return 'Vừa xong';
  if (min < 60) return `${min} phút`;
  const d = new Date(ts); const day = new Date(now);
  if (sameDay(d, day)) return hm(ts);
  day.setDate(day.getDate() - 1);
  return sameDay(d, day) ? 'Hôm qua' : dm(ts);
}

// memo: 1 tin moi chi ve lai dong cua hoi thoai do. Gio (time) do danh sach tinh san vi no doi theo dong ho.
export const ThreadItem = memo(function ThreadItem({ thread, time, muted, cloud, onPress, onLongPress }: {
  thread: Thread; time: string; muted: boolean; cloud: boolean; onPress: (t: Thread) => void; onLongPress: (t: Thread) => void;
}) {
  const hasUnread = thread.unread > 0 && !muted;
  return (
    <TouchableHighlight underlayColor={colors.separator} onPress={() => onPress(thread)} onLongPress={() => onLongPress(thread)}>
      <View style={styles.row}>
        {cloud && !thread.avatar ? (
          <View style={styles.cloudAvatar}><Ionicons name="cloud" size={28} color="#fff" /></View>
        ) : (
          <Avatar uri={thread.avatar} name={thread.name || thread.id} size={54} />
        )}
        <View style={styles.middle}>
          <View style={styles.nameRow}>
            <Text style={[styles.name, hasUnread && styles.nameUnread]} numberOfLines={1}>
              {thread.name || (thread.type === 'group' ? 'Nhóm' : thread.id)}
            </Text>
            {cloud ? <Ionicons name="pin" size={13} color={colors.textLight} style={{ marginLeft: 4 }} /> : null}
            {muted ? <Ionicons name="notifications-off" size={14} color={colors.textLight} style={{ marginLeft: 4 }} /> : null}
          </View>
          <Text style={[styles.preview, hasUnread && styles.previewUnread]} numberOfLines={1}>
            {preview(thread.last_message) || 'Bắt đầu trò chuyện'}
          </Text>
        </View>
        <View style={styles.right}>
          <Text style={styles.time}>{time}</Text>
          {hasUnread ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{thread.unread > 99 ? '99+' : thread.unread}</Text>
            </View>
          ) : <View style={{ height: 20 }} />}
        </View>
      </View>
    </TouchableHighlight>
  );
});

const styles = StyleSheet.create({
  cloudAvatar: { width: 54, height: 54, borderRadius: 27, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 12, backgroundColor: colors.bg },
  middle: { flex: 1, justifyContent: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  name: { fontSize: 16, color: colors.text, flexShrink: 1 },
  nameUnread: { fontWeight: '700' },
  preview: { fontSize: 14, color: colors.textMuted, marginTop: 3 },
  previewUnread: { color: colors.text, fontWeight: '500' },
  right: { alignItems: 'flex-end', gap: 6, minWidth: 48 },
  time: { fontSize: 12, color: colors.textLight },
  badge: { backgroundColor: colors.danger, borderRadius: 11, minWidth: 20, height: 20, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
});
