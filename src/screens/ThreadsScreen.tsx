import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useApp } from '../state/AppContext';
import { markThreadsRead, reloadThreads, useThreads } from '../state/threads';
import { keepVisible } from '../chat/store';
import { ThreadItem, timeLabel } from '../components/ThreadItem';
import { ZaloHeader } from '../components/ZaloHeader';
import { colors } from '../theme';
import { EmptyState } from '../components/EmptyState';
import { Thread } from '../types';

const Separator = () => <View style={styles.sep} />;
const keyOf = (t: Thread) => t.id;
// Dung lai o dau thi tai san tin cua cac dong dang thay -> bam vao la co ngay
const SETTLED = { itemVisiblePercentThreshold: 50, minimumViewTime: 300 };
const onVisible = ({ viewableItems }: { viewableItems: { key: string }[] }) => keepVisible(viewableItems.map((v) => v.key));

export function ThreadsScreen({ navigation }: any) {
  const { api, activeAccount, activeAccountId, isMuted, isAdmin } = useApp();
  const { threads, cloud, loaded, failed } = useThreads();
  const [refreshing, setRefreshing] = useState(false);

  // Danh sach tu cap nhat theo su kien; hoi lai khi mo tab de chac chan (vd. WebSocket dang rot)
  useFocusEffect(useCallback(() => { reloadThreads(); }, []));

  // "5 phut" -> "6 phut": moi phut tinh lai, chi dong nao doi chu moi ve lai
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    // Dong bo danh ba tren may chu co the mat vai phut (Zalo gioi han toc do) -> chay ngam, KHONG cho.
    // Ket qua ve qua su kien contacts_synced -> danh sach tu tai lai.
    if (api && activeAccountId && isAdmin) api.syncContacts(activeAccountId).catch(() => {});
    // Chi cho tai lai danh sach; toi da 8 giay de vong xoay luon tat
    await Promise.race([reloadThreads(), new Promise((r) => { setTimeout(r, 8000); })]);
    setRefreshing(false);
  }, [api, activeAccountId, isAdmin]);

  // My Documents luon ghim dau danh sach (nhu Zalo)
  const list = useMemo(() => (cloud ? [cloud, ...threads.filter((t) => t.id !== cloud.id)] : threads), [threads, cloud]);

  const onReadAll = useCallback(() => {
    if (!api || !activeAccountId) return;
    markThreadsRead(null);
    api.markAllRead(activeAccountId).catch(() => reloadThreads());
  }, [api, activeAccountId]);

  const openChat = useCallback((t: Thread) => {
    navigation.navigate('Chat', { threadId: t.id, threadType: t.type, name: t.name, avatar: t.avatar });
  }, [navigation]);

  const onLongPressThread = useCallback((t: Thread) => {
    if (t.unread <= 0 || !api || !activeAccountId) return;
    Alert.alert(t.name || 'Hội thoại', undefined, [
      { text: 'Đánh dấu đã đọc', onPress: () => { markThreadsRead([t.id]); api.markRead(activeAccountId, t.id).catch(() => reloadThreads()); } },
      { text: 'Đóng', style: 'cancel' },
    ]);
  }, [api, activeAccountId]);

  const cloudId = cloud?.id;
  const renderItem = useCallback(({ item }: { item: Thread }) => (
    <ThreadItem thread={item} time={timeLabel(item.last_ts, now)} muted={isMuted(item.id)} cloud={item.id === cloudId}
      onPress={openChat} onLongPress={onLongPressThread} />
  ), [now, isMuted, cloudId, openChat, onLongPressThread]);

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
          data={list}
          keyExtractor={keyOf}
          renderItem={renderItem}
          ItemSeparatorComponent={Separator}
          initialNumToRender={12}
          onViewableItemsChanged={onVisible}
          viewabilityConfig={SETTLED}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          ListEmptyComponent={
            loaded ? <EmptyState icon="chatbubble-ellipses-outline" title="Chưa có hội thoại" sub="Kéo xuống để đồng bộ, hoặc chờ tin nhắn mới." />
              : failed ? <EmptyState icon="cloud-offline-outline" title="Chưa kết nối được máy chủ" sub="Kéo xuống để thử lại." />
                : <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>
          }
          contentContainerStyle={list.length === 0 && styles.grow}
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
});
