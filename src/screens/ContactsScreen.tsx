import React, { memo, useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { ActivityIndicator, RefreshControl, SectionList, StyleSheet, Text, TouchableHighlight, View, TouchableOpacity } from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../state/AppContext';
import { ZaloHeader } from '../components/ZaloHeader';
import { Avatar } from '../components/Avatar';
import { readDisk, writeDisk } from '../state/disk';
import { colors } from '../theme';
import { EmptyState } from '../components/EmptyState';
import { fold } from '../chat/fold';
import { Contact } from '../types';

type Tab = 'friends' | 'groups';
type Section = { title: string; data: Contact[] };

// Giu danh ba theo tung Zalo (ca tren may): bam vao tab la co ngay, khong tai lai vai nghin nguoi moi lan. at = luc tai, 0 = da cu
interface Book { friends: Contact[]; groups: Contact[]; at: number }
const cache = new Map<string, Book>();
const FRESH_MS = 5 * 60000;
const fileOf = (accId: string) => `contacts-${accId}.json`;
function bookOf(accId: string): Book | undefined {
  if (!cache.has(accId)) { const saved = readDisk<Book>(fileOf(accId)); if (saved) cache.set(accId, saved); }
  return cache.get(accId);
}

const keyOf = (c: Contact) => c.id;
const renderHeader = ({ section }: { section: Section }) => <Text style={styles.sectionHeader}>{section.title}</Text>;

const ContactRow = memo(function ContactRow({ item, onPress }: { item: Contact; onPress: (c: Contact) => void }) {
  return (
    <TouchableHighlight underlayColor={colors.separator} onPress={() => onPress(item)}>
      <View style={styles.row}>
        <Avatar uri={item.avatar} name={item.name || item.id} size={48} />
        <Text style={styles.name}>{item.name || item.id}</Text>
        <View style={styles.rowActions}>
          <Ionicons name="call-outline" size={22} color={colors.textMuted} style={{ marginRight: 18 }} />
          <Ionicons name="videocam-outline" size={22} color={colors.textMuted} />
        </View>
      </View>
    </TouchableHighlight>
  );
});

export function ContactsScreen({ navigation }: any) {
  const { api, activeAccountId, subscribe } = useApp();
  const focused = useIsFocused();
  const [tab, setTab] = useState<Tab>('friends');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const book = activeAccountId ? bookOf(activeAccountId) : undefined;

  const load = useCallback(async (fresh = false) => {
    if (!api || !activeAccountId) return;
    setLoading(true);
    try {
      const c = await api.getContacts(activeAccountId, fresh);
      const next: Book = { friends: c.friends || [], groups: c.groups || [], at: Date.now() };
      cache.set(activeAccountId, next);
      redraw();
      setTimeout(() => writeDisk(fileOf(activeAccountId), next), 1000); // ve xong man hinh da
    } catch { /* giu danh ba dang co */ } finally { setLoading(false); }
  }, [api, activeAccountId]);

  useFocusEffect(useCallback(() => {
    const c = activeAccountId ? bookOf(activeAccountId) : undefined;
    if (!c || Date.now() - c.at > FRESH_MS) load();
  }, [load, activeAccountId]));

  // Danh ba vua doi tren may chu -> tai lai neu dang xem, khong thi de lan mo sau
  useEffect(() => subscribe((ev) => {
    if (ev.type !== 'contacts_synced' || ev.reason === 'unread_cleared') return;
    const c = cache.get(ev.accountId);
    if (c) c.at = 0;
    if (focused && ev.accountId === activeAccountId) load();
  }), [subscribe, focused, activeAccountId, load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    // May chu hoi lai Zalo co the mat vai giay -> vong xoay tat sau toi da 8 giay, danh ba ve sau tu hien
    await Promise.race([load(true), new Promise((r) => { setTimeout(r, 8000); })]);
    setRefreshing(false);
  }, [load]);

  const openChat = useCallback((c: Contact) => {
    navigation.navigate('Chat', { threadId: c.id, threadType: c.type, name: c.name, avatar: c.avatar });
  }, [navigation]);
  const renderItem = useCallback(({ item }: { item: Contact }) => <ContactRow item={item} onPress={openChat} />, [openChat]);

  // Bo dau + xep ten 1 lan khi tai xong, go tim chi con loc
  const rows = useMemo(() => {
    const withKey = (list?: Contact[]) => (list ?? []).map((c) => ({ c, key: fold((c.name || '').trim()) }));
    return { friends: withKey(book?.friends).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)), groups: withKey(book?.groups) };
  }, [book]);

  const sections = useMemo<Section[]>(() => {
    const q = fold(query.trim());
    const hits = rows[tab].filter((r) => r.key.includes(q));
    if (tab === 'groups') return [{ title: `Nhóm (${hits.length})`, data: hits.map((r) => r.c) }];
    // Nhom ban be theo chu cai dau (Đạt -> D, Ánh -> A)
    const map = new Map<string, Contact[]>();
    for (const { c, key } of hits) {
      const title = /^[a-z]/.test(key) ? key[0].toUpperCase() : '#';
      const list = map.get(title);
      if (list) list.push(c); else map.set(title, [c]);
    }
    return [...map].sort(([a], [b]) => (a < b ? -1 : 1)).map(([title, data]) => ({ title, data }));
  }, [rows, query, tab]);

  return (
    <View style={styles.container}>
      <ZaloHeader search={query} onSearchChange={setQuery} placeholder="Tìm bạn bè, nhóm" />

      <View style={styles.tabs}>
        <TouchableOpacity style={[styles.tab, tab === 'friends' && styles.tabActive]} onPress={() => setTab('friends')}>
          <Text style={[styles.tabText, tab === 'friends' && styles.tabTextActive]}>Bạn bè</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tab, tab === 'groups' && styles.tabActive]} onPress={() => setTab('groups')}>
          <Text style={[styles.tabText, tab === 'groups' && styles.tabTextActive]}>Nhóm</Text>
        </TouchableOpacity>
      </View>

      {loading && !book ? (
        <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={keyOf}
          stickySectionHeadersEnabled
          renderSectionHeader={renderHeader}
          renderItem={renderItem}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
          ListEmptyComponent={<EmptyState icon={tab === 'friends' ? 'people-outline' : 'people-circle-outline'} title={`Chưa có ${tab === 'friends' ? 'bạn bè' : 'nhóm'}`} sub="Danh bạ tự cập nhật khi Zalo đăng nhập trên máy chủ." />}
          contentContainerStyle={sections.length === 0 && styles.grow}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  tabs: { flexDirection: 'row', backgroundColor: colors.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12 },
  tabActive: { borderBottomWidth: 2, borderBottomColor: colors.primary },
  tabText: { fontSize: 15, color: colors.textMuted, fontWeight: '600' },
  tabTextActive: { color: colors.text },
  sectionHeader: { backgroundColor: colors.bgMuted, paddingHorizontal: 16, paddingVertical: 5, fontSize: 13, color: colors.textMuted, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 12, backgroundColor: colors.bg },
  name: { flex: 1, fontSize: 16, color: colors.text },
  rowActions: { flexDirection: 'row', alignItems: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  grow: { flexGrow: 1 },
  empty: { color: colors.textMuted, textAlign: 'center' },
});
