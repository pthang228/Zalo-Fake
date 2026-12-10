import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useApp } from '../state/AppContext';
import { ThreadItem } from '../components/ThreadItem';
import { ZaloHeader } from '../components/ZaloHeader';
import { colors } from '../theme';
import { EmptyState } from '../components/EmptyState';
import { Thread } from '../types';

export function ThreadsScreen({ navigation }: any) {
  const { api, activeAccount, subscribe, isMuted, isAdmin } = useApp();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [cloud, setCloud] = useState<Thread | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    if (!api || !activeAccount) { setThreads([]); setCloud(null); return; }
    try {
      const r = await api.listThreadsWithCloud(activeAccount.id);
      setThreads(r.threads); setCloud(r.cloud);
    } catch { /* */ }
  }, [api, activeAccount]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    const unsub = subscribe((ev) => {
      if (ev.type === 'connected') { load(); return; }
      if ((ev.type === 'message' || ev.type === 'history_message' || ev.type === 'deleted' || ev.type === 'history_synced' || ev.type === 'contacts_synced')
        && (!('accountId' in ev) || ev.accountId === activeAccount?.id)) {
        load();
      }
    });
    return unsub;
  }, [subscribe, activeAccount, load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    // Dong bo danh ba tren may chu co the mat vai phut (Zalo gioi han toc do) -> chay ngam, KHONG cho.
    // Ket qua ve qua su kien contacts_synced -> danh sach tu tai lai.
    if (api && activeAccount && isAdmin) api.syncContacts(activeAccount.id).catch(() => {});
    // Chi cho tai lai danh sach; toi da 8 giay de vong xoay luon tat
    await Promise.race([load(), new Promise((r) => setTimeout(r, 8000))]);
    setRefreshing(false);
  }, [api, activeAccount, load, isAdmin]);

  // My Documents luon ghim dau danh sach (nhu Zalo)
  const filtered = useMemo(() => {
    if (!query.trim()) return cloud ? [cloud, ...threads.filter((t) => t.id !== cloud.id)] : threads;
    const q = query.toLowerCase();
    return threads.filter((t) => (t.name || '').toLowerCase().includes(q) || (t.last_message || '').toLowerCase().includes(q));
  }, [threads, query, cloud]);

  const onReadAll = useCallback(async () => {
    if (!api || !activeAccount) return;
    try { await api.markAllRead(activeAccount.id); await load(); } catch { /* */ }
  }, [api, activeAccount, load]);

  const onLongPressThread = (t: Thread) => {
    if (t.unread <= 0 || !api || !activeAccount) return;
    Alert.alert(t.name || 'Hội thoại', undefined, [
      { text: 'Đánh dấu đã đọc', onPress: async () => { await api.markRead(activeAccount.id, t.id); load(); } },
      { text: 'Đóng', style: 'cancel' },
    ]);
  };

  return (
    <View style={styles.container}>
      <ZaloHeader
        onSearchPress={() => navigation.navigate('Search')}
        actions={[
          { icon: 'checkmark-done-outline', onPress: onReadAll },
          // Chi admin dang nhap Zalo; nhan vien chi dung Zalo admin da giao
          ...(isAdmin ? [{ icon: 'add' as const, onPress: () => navigation.navigate('AddAccount') }] : []),
        ]}
      />

      {!activeAccount ? (
        <EmptyState icon="chatbubbles-outline" title={isAdmin ? 'Chưa đăng nhập tài khoản Zalo' : 'Chưa được giao Zalo nào'}
          sub={isAdmin ? 'Vào tab "Cá nhân" để thêm tài khoản.' : 'Nhờ admin giao Zalo cho bạn trong Quản lý → Nhân viên.'} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(t) => t.id}
          renderItem={({ item }) => (
            <ThreadItem
              thread={item}
              muted={isMuted(item.id)}
              cloud={item.id === cloud?.id}
              onPress={() => navigation.navigate('Chat', { threadId: item.id, threadType: item.type, name: item.name, avatar: item.avatar })}
              onLongPress={() => onLongPressThread(item)}
            />
          )}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          ListEmptyComponent={
            <EmptyState icon={query ? 'search-outline' : 'chatbubble-ellipses-outline'} title={query ? 'Không tìm thấy' : 'Chưa có hội thoại'}
              sub={query ? 'Thử từ khóa khác' : 'Kéo xuống để đồng bộ, hoặc chờ tin nhắn mới.'} />
          }
          contentContainerStyle={filtered.length === 0 && styles.grow}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.separator, marginLeft: 82 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  grow: { flexGrow: 1 },
  emptyTitle: { fontSize: 17, fontWeight: '600', color: colors.text },
  emptySub: { fontSize: 14, color: colors.textMuted, textAlign: 'center', marginTop: 8 },
});
