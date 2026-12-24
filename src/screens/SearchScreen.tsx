import React, { memo, useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../state/AppContext';
import { Avatar } from '../components/Avatar';
import { colors } from '../theme';
import { Message, SearchAll, SearchContact, SearchFilter } from '../types';
import { Highlight, snippetAround } from '../chat/highlight';
import { dm, hm, sameDay } from '../format';
import { useStable } from '../useStable';

const RECENT_KEY = 'zf:recentSearch';
const FAILED = 'Không tìm được. Kiểm tra kết nối tới máy chủ rồi thử lại.';
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
// Gio kieu Zalo: hom nay "10:25", trong tuan "T3", cu hon "12/10", khac nam "12/10/25"
function when(ts: number) {
  const d = new Date(ts); const now = new Date();
  if (sameDay(d, now)) return hm(ts);
  if (now.getTime() - ts < 6 * 86400000) return WD[d.getDay()];
  return dm(ts) + (d.getFullYear() !== now.getFullYear() ? '/' + String(d.getFullYear()).slice(2) : '');
}
function msgText(m: Message) {
  const t = (m.msg_type || '').toLowerCase(); const a: any = m.attachments || {};
  if (t.includes('file') && a.title) return `📎 ${a.title}`;
  return m.content || (t.includes('photo') || t.includes('image') ? '[Hình ảnh]' : t.includes('video') ? '[Video]' : '[Đính kèm]');
}

type Hit = SearchAll['messages']['items'][number];

// Cac dong deu memo: go them 1 chu khong phai ve lai ket qua dang hien
const ContactRow = memo(function ContactRow({ c, q, onOpen }: { c: SearchContact; q: string; onOpen: (c: SearchContact) => void }) {
  return (
    <TouchableOpacity style={styles.cRow} onPress={() => onOpen(c)}>
      <Avatar uri={c.avatar} name={c.name || c.id} size={48} />
      <Highlight text={c.name || c.id} q={q} style={styles.cName} numberOfLines={1} />
      {c.stranger ? <View style={styles.tag}><Text style={styles.tagText}>Người lạ</Text></View> : null}
      <TouchableOpacity style={styles.msgBtn} onPress={() => onOpen(c)}><Text style={styles.msgBtnText}>Nhắn tin</Text></TouchableOpacity>
    </TouchableOpacity>
  );
});

// 1 hoi thoai co tin khop (tin moi nhat + so ket qua)
const HitRow = memo(function HitRow({ hit, q, onOpen }: { hit: Hit; q: string; onOpen: (hit: Hit) => void }) {
  const { thread, message, count } = hit;
  return (
    <TouchableOpacity style={styles.row} onPress={() => onOpen(hit)}>
      <Avatar uri={thread.avatar} name={thread.name || thread.id} size={48} />
      <View style={styles.mid}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>{thread.name || thread.id}</Text>
          <Text style={styles.time}>{when(message.ts)}</Text>
        </View>
        <Highlight text={(message.is_self ? 'Bạn: ' : '') + snippetAround(msgText(message), q)} q={q} style={styles.snippet} numberOfLines={1} />
        {count > 1 ? (
          <View style={styles.countRow}><Text style={styles.countText}>{count > 99 ? '99+' : count} kết quả phù hợp</Text><Ionicons name="chevron-forward" size={16} color={colors.textMuted} /></View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
});

// 1 tin khop khi tim trong 1 hoi thoai
const MessageRow = memo(function MessageRow({ m, q, peer, onOpen }: { m: Message; q: string; peer: string; onOpen: (m: Message) => void }) {
  const who = m.is_self ? 'Bạn' : m.sender_name || peer;
  return (
    <TouchableOpacity style={[styles.row, { paddingHorizontal: 16 }]} onPress={() => onOpen(m)}>
      <Avatar uri={null} name={who} size={44} />
      <View style={styles.mid}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>{who}</Text>
          <Text style={styles.time}>{when(m.ts)}</Text>
        </View>
        <Highlight text={snippetAround(msgText(m), q)} q={q} style={styles.snippet} numberOfLines={2} />
      </View>
    </TouchableOpacity>
  );
});
const Separator = () => <View style={styles.sep} />;
const keyOf = (m: Message) => m.id;

// Tim kiem kieu Zalo. Khong co threadId: tim tat ca (Lien he / Nhom / Tin nhan). Co threadId: tim trong 1 hoi thoai.
export function SearchScreen({ route, navigation }: any) {
  const { threadId, threadName, threadType, avatar, q: q0, filter: filter0 } = route.params || {};
  const inThread = !!threadId;
  const { api, activeAccountId } = useApp();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState<string>(q0 || '');
  const [filter, setFilter] = useState<SearchFilter>(filter0 || null);
  // Ket qua giu kem tu khoa cua no (q): dang go tu moi thi ket qua cu van hien dung nhu cu
  const [all, setAll] = useState<SearchAll | null>(null);
  const [found, setFound] = useState<{ q: string; total: number; messages: Message[] } | null>(null); // tim trong 1 hoi thoai
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [showAll, setShowAll] = useState<{ contacts: boolean; groups: boolean }>({ contacts: false, groups: false });
  const [recent, setRecent] = useState<string[]>([]);
  const q = query.trim();
  const empty = !q && !filter;

  useEffect(() => { AsyncStorage.getItem(RECENT_KEY).then((v) => setRecent(v ? JSON.parse(v) : [])).catch(() => {}); }, []);
  const remember = () => {
    if (!q) return;
    const next = [q, ...recent.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 10);
    setRecent(next); AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {});
  };

  useEffect(() => {
    setLoading(false); setFailed(false);
    if (!api || !activeAccountId || empty) { setAll(null); setFound(null); return; }
    const ctl = new AbortController();
    const run = async () => {
      setLoading(true);
      try {
        if (inThread) {
          const r = await api.searchThread(activeAccountId, threadId, q, { filter, signal: ctl.signal });
          if (!ctl.signal.aborted) setFound({ q, ...r });
        } else {
          const r = await api.searchAll(activeAccountId, q, { filter, limit: 3, signal: ctl.signal });
          if (!ctl.signal.aborted) { setAll(r); setShowAll({ contacts: false, groups: false }); }
        }
      } catch { if (!ctl.signal.aborted) setFailed(true); }
      if (!ctl.signal.aborted) setLoading(false);
    };
    const timer = setTimeout(run, q ? 200 : 0);
    // Go tiep, doi bo loc hay roi man tim kiem: huy lenh dang chay, khong de no chiem may chu va app
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [api, activeAccountId, inThread, threadId, q, filter, empty]);

  // "Xem them" tin nhan: tai them nhom hoi thoai (tim tat ca) / tin (trong hoi thoai).
  // cur === ...: trong luc cho ma da co ket qua cua tu khoa khac thi bo
  const loadMore = async () => {
    if (!api || !activeAccountId || more) return;
    setMore(true);
    try {
      if (found) {
        const r = await api.searchThread(activeAccountId, threadId, found.q, { filter, offset: found.messages.length });
        setFound((cur) => (cur === found ? { ...cur, messages: [...cur.messages, ...r.messages] } : cur));
      } else if (all) {
        const r = await api.searchAll(activeAccountId, all.q, { filter, offset: all.messages.items.length, limit: 20 });
        setAll((cur) => (cur === all ? { ...cur, messages: { ...cur.messages, items: [...cur.messages.items, ...r.messages.items] } } : cur));
      }
    } catch { /* bam lai de thu lai */ } finally { setMore(false); }
  };

  const goChat = (c: SearchContact, focus?: Message) => {
    remember();
    navigation.navigate('Chat', { threadId: c.id, threadType: c.type, name: c.name, avatar: c.avatar, ...(focus ? { focusMsgId: focus.id, focusTs: focus.ts } : {}) });
  };
  const openContact = useStable((c: SearchContact) => goChat(c));
  const openHit = useStable(({ thread, message, count }: Hit) => {
    if (count === 1) { goChat(thread, message); return; }
    remember();
    navigation.push('Search', { threadId: thread.id, threadName: thread.name, threadType: thread.type, avatar: thread.avatar, q: query });
  });
  const openMessage = useStable((m: Message) => goChat({ id: threadId, type: threadType || m.thread_type || 'user', name: threadName, avatar }, m));
  const foundQ = found?.q ?? '';
  const renderMessage = useCallback(({ item }: { item: Message }) => (
    <MessageRow m={item} q={foundQ} peer={threadName} onOpen={openMessage} />
  ), [foundQ, threadName, openMessage]);

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
      <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={10}><Ionicons name="chevron-back" size={28} color="#fff" /></TouchableOpacity>
      <View style={styles.box}>
        <View style={styles.boxIcon}>{loading ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name="search" size={20} color={colors.textMuted} />}</View>
        <TextInput style={styles.input} value={query} onChangeText={setQuery} autoFocus={!q0} placeholder={inThread ? 'Tìm tin nhắn' : 'Tìm kiếm'}
          placeholderTextColor={colors.textLight} returnKeyType="search" onSubmitEditing={remember} autoCorrect={false} />
        {query ? <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}><Ionicons name="close-circle" size={20} color={colors.textLight} /></TouchableOpacity> : null}
      </View>
    </View>
  );

  const chips = (
    <View style={styles.chips}>
      {(['link', 'file'] as const).map((f) => (
        <TouchableOpacity key={f} style={[styles.chip, filter === f && styles.chipOn]} onPress={() => setFilter((c) => (c === f ? null : f))}>
          <Ionicons name={filter === f ? 'radio-button-on' : 'radio-button-off'} size={20} color={filter === f ? colors.primary : colors.textLight} />
          <Text style={[styles.chipText, filter === f && { color: colors.primary }]}>{f === 'link' ? 'Link' : 'File'}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  // ---------- Tim trong 1 hoi thoai ----------
  if (inThread) {
    const list = found?.messages ?? []; const total = found?.total ?? 0;
    return (
      <View style={styles.root}>
        {header}
        <View style={styles.threadBar}>
          <Avatar uri={avatar || null} name={threadName || threadId} size={28} />
          <Text style={styles.threadBarText} numberOfLines={1}>Trong: <Text style={{ fontWeight: '700' }}>{threadName || 'hội thoại'}</Text></Text>
        </View>
        <FlatList
          data={list}
          keyExtractor={keyOf}
          keyboardShouldPersistTaps="handled"
          onScrollBeginDrag={Keyboard.dismiss}
          ListHeaderComponent={
            <View style={styles.section}>
              <Text style={styles.sTitle}>Tin nhắn {total ? <Text style={styles.sCount}>({total > 99 ? '99+' : total})</Text> : null}</Text>
              {chips}
              {failed ? <Text style={styles.none}>{FAILED}</Text> : null}
            </View>
          }
          renderItem={renderMessage}
          ItemSeparatorComponent={Separator}
          ListEmptyComponent={empty ? <Text style={styles.none}>Nhập từ khoá, hoặc chọn Link / File</Text>
            : found && !failed ? <Text style={styles.none}>Không tìm thấy tin nhắn phù hợp</Text> : null}
          ListFooterComponent={list.length < total ? (
            <TouchableOpacity style={styles.more} onPress={loadMore}>{more ? <ActivityIndicator color={colors.primary} /> : <><Text style={styles.moreText}>Xem thêm</Text><Ionicons name="chevron-down" size={18} color={colors.text} /></>}</TouchableOpacity>
          ) : null}
        />
      </View>
    );
  }

  // ---------- Tim tat ca ----------
  const contacts = all?.contacts || []; const groups = all?.groups || [];
  const msgs = all?.messages;
  const nothing = all && !contacts.length && !groups.length && !msgs?.total;

  return (
    <View style={styles.root}>
      {header}
      <ScrollView keyboardShouldPersistTaps="handled" onScrollBeginDrag={Keyboard.dismiss} contentContainerStyle={{ paddingBottom: insets.bottom + 30 }}>
        {empty ? (
          <View style={styles.section}>
            <View style={styles.sHead}>
              <Text style={styles.sTitle}>Tìm gần đây</Text>
              {recent.length ? <TouchableOpacity onPress={() => { setRecent([]); AsyncStorage.removeItem(RECENT_KEY).catch(() => {}); }}><Text style={styles.link}>Xoá</Text></TouchableOpacity> : null}
            </View>
            {recent.length ? recent.map((r) => (
              <TouchableOpacity key={r} style={styles.recent} onPress={() => setQuery(r)}>
                <Ionicons name="time-outline" size={20} color={colors.textMuted} />
                <Text style={styles.recentText} numberOfLines={1}>{r}</Text>
                <Ionicons name="arrow-up-outline" size={18} color={colors.textLight} style={{ transform: [{ rotate: '-45deg' }] }} />
              </TouchableOpacity>
            )) : <Text style={styles.hint}>Tìm bạn bè, nhóm và tin nhắn. Gõ không dấu cũng được: “ban” sẽ ra “bạn”, “bằng”…</Text>}
            <Text style={[styles.sTitle, { marginTop: 18 }]}>Lọc nhanh tin nhắn</Text>
            {chips}
          </View>
        ) : null}

        {failed ? <Text style={styles.none}>{FAILED}</Text> : null}
        {nothing && !filter ? (
          <View style={styles.noneWrap}>
            <Ionicons name="search-outline" size={46} color={colors.textLight} />
            <Text style={styles.none}>Không tìm thấy kết quả cho “{all.q}”</Text>
            <Text style={styles.hint}>Kiểm tra lại chính tả, hoặc thử từ khoá ngắn hơn.</Text>
          </View>
        ) : null}

        {!empty && contacts.length ? (
          <View style={styles.section}>
            <Text style={styles.sTitle}>Liên hệ <Text style={styles.sCount}>({contacts.length})</Text></Text>
            {(showAll.contacts ? contacts : contacts.slice(0, 3)).map((c) => <ContactRow key={c.id} c={c} q={all!.q} onOpen={openContact} />)}
            {contacts.length > 3 && !showAll.contacts ? <SeeMore onPress={() => setShowAll((s) => ({ ...s, contacts: true }))} /> : null}
          </View>
        ) : null}

        {!empty && groups.length ? (
          <View style={styles.section}>
            <Text style={styles.sTitle}>Nhóm <Text style={styles.sCount}>({groups.length})</Text></Text>
            {(showAll.groups ? groups : groups.slice(0, 3)).map((c) => <ContactRow key={c.id} c={c} q={all!.q} onOpen={openContact} />)}
            {groups.length > 3 && !showAll.groups ? <SeeMore onPress={() => setShowAll((s) => ({ ...s, groups: true }))} /> : null}
          </View>
        ) : null}

        {!empty && msgs && (msgs.total > 0 || filter) ? (
          <View style={styles.section}>
            <Text style={styles.sTitle}>Tin nhắn <Text style={styles.sCount}>({msgs.total > 99 ? '99+' : msgs.total})</Text></Text>
            {chips}
            {msgs.items.map((it, i) => (
              <React.Fragment key={it.thread.id}>
                {i > 0 ? <View style={styles.rowSep} /> : null}
                <HitRow hit={it} q={all!.q} onOpen={openHit} />
              </React.Fragment>
            ))}
            {!msgs.items.length ? <Text style={styles.none}>Không có tin nhắn phù hợp</Text> : null}
            {msgs.items.length < msgs.threads ? <SeeMore loading={more} onPress={loadMore} /> : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function SeeMore({ onPress, loading }: { onPress: () => void; loading?: boolean }) {
  return (
    <TouchableOpacity style={styles.more} onPress={onPress} disabled={loading}>
      {loading ? <ActivityIndicator color={colors.primary} /> : <><Text style={styles.moreText}>Xem thêm</Text><Ionicons name="chevron-down" size={18} color={colors.text} /></>}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgMuted },
  header: { backgroundColor: colors.headerBlue, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingBottom: 10 },
  box: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 10, height: 40 },
  boxIcon: { width: 20, alignItems: 'center' },
  input: { flex: 1, fontSize: 16, color: colors.text, padding: 0 },
  section: { backgroundColor: colors.bg, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, marginBottom: 8 },
  sHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sTitle: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 6 },
  sCount: { fontWeight: '400', color: colors.textMuted },
  link: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 14, color: colors.textMuted, lineHeight: 20, paddingVertical: 6, textAlign: 'center' },
  recent: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  recentText: { flex: 1, fontSize: 15, color: colors.text },
  chips: { flexDirection: 'row', gap: 10, paddingVertical: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.bgMuted, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: 'transparent' },
  chipOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { fontSize: 15, color: colors.text },
  cRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  cName: { flex: 1, fontSize: 16, color: colors.text },
  tag: { backgroundColor: colors.bgMuted, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  tagText: { fontSize: 11, color: colors.textMuted, fontWeight: '600' },
  msgBtn: { backgroundColor: colors.primarySoft, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6 },
  msgBtnText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 10, paddingHorizontal: 0, backgroundColor: colors.bg },
  rowSep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.separator, marginLeft: 60 },
  mid: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 16, color: colors.text },
  time: { fontSize: 12.5, color: colors.textMuted },
  snippet: { fontSize: 14.5, color: colors.textMuted, marginTop: 3 },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 6 },
  countText: { fontSize: 14.5, color: colors.text, fontWeight: '500' },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator, marginTop: 4 },
  moreText: { fontSize: 15, fontWeight: '600', color: colors.text },
  noneWrap: { alignItems: 'center', paddingTop: 50, paddingHorizontal: 30, gap: 8 },
  none: { fontSize: 15, color: colors.textMuted, textAlign: 'center', paddingVertical: 14 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.separator, marginLeft: 72 },
  threadBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.bg, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  threadBarText: { flex: 1, fontSize: 14, color: colors.textMuted },
});
