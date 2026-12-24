import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { ApiClient } from '../api/client';
import { useApp } from '../state/AppContext';
import { getThreads, markThreadsRead, reloadThreads, useCloudThread } from '../state/threads';
import { MessageBubble } from '../components/MessageBubble';
import { AlbumBubble, imgOf } from '../components/AlbumBubble';
import { Composer } from '../components/Composer';
import { ImageViewer, ViewImage } from '../components/ImageViewer';
import { MessageActionSheet, SheetAction } from '../components/MessageActionSheet';
import { copyMessages, detailText, hasRealText, loadHidden, loadPins, Pin, remindAt, saveHidden, savePins, speak, textOf, translate } from '../chat/messageTools';
import { addMessages, buildRows, getSnapshot, mergeLatest, PAGE, patchMessage, Row, rowMessages, saveSnapshot } from '../chat/messageList';
import { ShortcutPanel, ShortcutPicker } from '../components/Shortcuts';
import { StickerPicker } from '../components/StickerPicker';
import { VideoViewer } from '../components/VideoViewer';
import { colors } from '../theme';
import { hm } from '../format';
import { useStable } from '../useStable';
import { Message, MessageQuote, Shortcut } from '../types';

interface RowActions {
  toggleStatus: (m: Message) => void; menu: (m: Message, album: Message[] | null) => void; select: (ids: string[]) => void;
  image: (img: ViewImage) => void; video: (url: string) => void;
  heart: (m: Message) => void; forward: (items: Message[]) => void; quote: (q: MessageQuote) => void;
}

// 1 dong (tin hoac album). memo: go phim, tin moi, doi phuong dang soan... khong lam cac dong khac phai ve lai
const ChatRow = memo(function ChatRow({ row, status, flash, checked, act }: {
  row: Row; status: string | null; flash: boolean; checked: boolean | null; act: RowActions; // checked null = khong o che do chon nhieu
}) {
  const inner = (
    <>
      {row.stamp ? <View style={styles.dayWrap}><Text style={styles.dayText}>{row.stamp}</Text></View> : null}
      {row.type === 'album' ? (
        <>
          {row.showSender && row.items[0].sender_name ? <Text style={styles.albumSender}>{row.items[0].sender_name}</Text> : null}
          <AlbumBubble items={row.items} self={row.items[0].is_self} onOpenImage={act.image}
            onLongPress={(m) => act.menu(m, row.items)} onForward={() => act.forward(row.items)} />
        </>
      ) : (
        <MessageBubble
          message={row.message}
          showSender={row.showSender}
          showAvatar={row.last}
          showTime={row.last}
          showHeart={row.last}
          onLongPress={(m) => act.menu(m, null)}
          onPress={() => act.toggleStatus(row.message)}
          onOpenVideo={act.video}
          onOpenImage={act.image}
          onHeart={act.heart}
          onForward={(m) => act.forward([m])}
          onQuotePress={act.quote}
        />
      )}
      {status && row.type === 'msg' ? (
        <Text style={[styles.tapStatus, row.message.is_self ? styles.tapStatusSelf : styles.tapStatusOther]}>{status}</Text>
      ) : null}
    </>
  );
  const body = flash ? <View style={styles.flash}>{inner}</View> : inner;
  if (checked === null) return body;
  return (
    <TouchableOpacity activeOpacity={0.7} onPress={() => act.select(rowMessages(row).map((m) => m.id))} style={[styles.selRow, checked && styles.selRowOn]}>
      <Ionicons name={checked ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={checked ? colors.primary : colors.textLight} style={styles.selIcon} />
      <View style={{ flex: 1 }} pointerEvents="none">{body}</View>
    </TouchableOpacity>
  );
});
const keyOf = (r: Row) => r.id;

// key: doi Zalo / hoi thoai = man moi hoan toan, khong lan tin cua hoi thoai truoc
export function ChatScreen({ route, navigation }: any) {
  const { api, activeAccountId } = useApp();
  if (!api || !activeAccountId) return null;
  return <Chat key={`${activeAccountId}:${route.params.threadId}`} api={api} accId={activeAccountId} route={route} navigation={navigation} />;
}

function Chat({ api, accId, route, navigation }: { api: ApiClient; accId: string; route: any; navigation: any }) {
  const { threadId, threadType, name, avatar, focusMsgId, focusTs } = route.params;
  const { subscribe, canSend, isAdmin } = useApp();
  const insets = useSafeAreaInsets();
  // Vua mo hoi thoai nay luc nay -> hien ngay tin cu trong luc cho may chu. Di tim 1 tin cu the thi khong dung (co the thieu khuc giua)
  const snapshotKey = `${accId}:${threadId}`;
  const [snapshot] = useState(() => (focusMsgId ? undefined : getSnapshot(snapshotKey)));
  const [messages, setMessages] = useState<Message[]>(snapshot?.messages ?? []);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [actionTarget, setActionTarget] = useState<Message | null>(null);
  const [actionAlbum, setActionAlbum] = useState<Message[] | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [peerTyping, setPeerTyping] = useState(false);
  // Moc thoi gian da xem / da nhan: tin nao co ts <= moc thi coi la da xem/nhan
  const [seenUpToTs, setSeenUpToTs] = useState(snapshot?.seenTs ?? 0);
  const [deliveredUpToTs, setDeliveredUpToTs] = useState(snapshot?.deliveredTs ?? 0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showStickers, setShowStickers] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [image, setImage] = useState<ViewImage | null>(null);
  const listRef = useRef<FlatList>(null);
  const jumping = useRef(!!focusMsgId); // dang xem tin cu (nhay toi tin ghim / cuon len) -> khong tu cuon xuong cuoi
  const typingTimer = useRef<any>(null);
  // Khong dung FlatList.scrollToEnd: no tinh theo chieu cao uoc chung, dong chua do xong thi dung o giua chung
  const toEnd = () => (listRef.current?.getNativeScrollRef() as any)?.scrollToEnd({ animated: false });

  // Da doc (so chua doc) + "da xem" gui cho doi phuong
  const markSeen = useCallback(() => {
    markThreadsRead([threadId]);
    api.markRead(accId, threadId).catch(() => {});
    api.sendSeen(accId, { threadId, threadType }).catch(() => {});
  }, [api, accId, threadId, threadType]);
  // Nhieu tin toi 1 luc (vd. dong bo lai sau khi rot mang) -> bao 1 lan
  const seenTimer = useRef<any>(null);
  const markSeenSoon = useCallback(() => {
    seenTimer.current ??= setTimeout(() => { seenTimer.current = null; markSeen(); }, 300);
  }, [markSeen]);

  const arrivedAt = useRef(new Map<string, number>()); // id tin -> luc no toi qua WebSocket
  const shownLoad = useRef(0);
  const noMoreOlder = useRef(false);
  const load = useCallback(async () => {
    const start = Date.now();
    try {
      const res = await api.loadThread(accId, threadId, { limit: PAGE });
      if (start < shownLoad.current) return; // lan tai sau da ve truoc
      shownLoad.current = start;
      noMoreOlder.current = false;
      // Tin toi sau luc hoi may chu thi chua co trong cau tra loi -> giu lai
      setMessages((prev) => mergeLatest(prev, res.messages, (id) => (arrivedAt.current.get(id) ?? 0) >= start));
      setSeenUpToTs(res.seenTs || 0);
      setDeliveredUpToTs(res.deliveredTs || 0);
      markSeen();
    } catch { /* mat mang: giu tin dang co, noi lai duoc thi tai lai */ }
  }, [api, accId, threadId, markSeen]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (messages.length) saveSnapshot(snapshotKey, { messages, seenTs: seenUpToTs, deliveredTs: deliveredUpToTs });
  }, [snapshotKey, messages, seenUpToTs, deliveredUpToTs]);

  useEffect(() => subscribe((ev) => {
    if (ev.type === 'connected') { load(); return; }
    if (!('accountId' in ev) || ev.accountId !== accId) return;
    switch (ev.type) {
      case 'history_synced': load(); break;
      case 'message': case 'history_message':
        if (ev.message.thread_id !== threadId) break;
        arrivedAt.current.set(ev.message.id, Date.now());
        setMessages((prev) => addMessages(prev, [ev.message]));
        if (!ev.message.is_self) { markSeenSoon(); setPeerTyping(false); }
        break;
      case 'reaction': setMessages((prev) => patchMessage(prev, ev.msgId, { reactions: ev.reactions })); break;
      case 'recalled': setMessages((prev) => patchMessage(prev, ev.msgId, { msg_type: 'recalled', content: 'Tin đã được thu hồi', attachments: null })); break;
      case 'deleted': // Xoa tin phia minh (tu Zalo dien thoai/PC) -> go khoi man hinh nhu Zalo
        setMessages((prev) => (prev.some((m) => ev.msgIds.includes(m.id)) ? prev.filter((m) => !ev.msgIds.includes(m.id)) : prev));
        break;
      case 'typing':
        if (ev.threadId !== threadId) break;
        setPeerTyping(true);
        clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setPeerTyping(false), 4000);
        break;
      case 'seen': if (ev.threadId === threadId) setSeenUpToTs(Date.now()); break;
      case 'delivered': if (ev.threadId === threadId) setDeliveredUpToTs(Date.now()); break;
    }
  }), [subscribe, accId, threadId, load, markSeenSoon]);

  // Tu tai tin cu khi cuon gan dau (khong can nut). Het tin thi dung.
  const olderBusy = useRef(false);
  const scrollY = useRef(0);
  const contentH = useRef(0);
  const keepFrom = useRef<{ y: number; h: number } | null>(null); // web: giu nguyen cho dang doc khi chen tin cu len tren
  const armed = useRef(false); // chi tu tai sau khi danh sach da cuon xuong cuoi (tranh tai luc vua mo)
  const loadOlder = useCallback(async () => {
    if (olderBusy.current || noMoreOlder.current || messages.length < 30) return;
    olderBusy.current = true;
    setLoadingOlder(true);
    try {
      const older = await api.listMessages(accId, threadId, { limit: PAGE, before: messages[0].ts });
      if (older.length < PAGE) noMoreOlder.current = true;
      if (Platform.OS === 'web' && older.length) keepFrom.current = { y: scrollY.current, h: contentH.current };
      setMessages((prev) => addMessages(prev, older));
    } catch { /* */ } finally { olderBusy.current = false; setLoadingOlder(false); }
  }, [messages, api, accId, threadId]);
  // Tai xong ma van dang o sat dau (khong con su kien cuon de goi lai) -> tai tiep
  useEffect(() => {
    if (loadingOlder || !armed.current || noMoreOlder.current || scrollY.current >= 400) return;
    const t = setTimeout(() => { if (scrollY.current < 400) loadOlder(); }, 300);
    return () => clearTimeout(t);
  }, [loadingOlder, loadOlder]);

  const openZalo = async () => {
    try { await Linking.openURL('zalo://'); }
    catch { Linking.openURL('https://zalo.me').catch(() => {}); }
  };

  // Goi thoai / video that qua backend (WebRTC <-> Zalo). Nhom: chua ho tro.
  const onCall = (kind: 'audio' | 'video') => {
    if (threadType === 'group') return Alert.alert('Gọi nhóm', 'Chưa hỗ trợ gọi nhóm trong ZaloFake.', [{ text: 'Đóng', style: 'cancel' }, { text: 'Mở Zalo', onPress: openZalo }]);
    if (!canSend(accId)) return Alert.alert('Không gọi được', 'Bạn chỉ được xem Zalo này.');
    navigation.navigate('Call', { accountId: accId, direction: 'out', threadId, name, avatar, video: kind === 'video' });
  };

  const onSelectSticker = async (s: { stickerId: number; cateId: number; type: number }) => {
    try { await api.sendSticker(accId, { ...s, threadId, threadType }); }
    catch (e: any) { Alert.alert('Lỗi', e.message); }
  };

  // --- Hanh dong tren tin (long-press) ---
  const closeSheet = () => { setActionTarget(null); setActionAlbum(null); };
  const react = async (m: Message, icon: string) => {
    try { await api.reactMessage(accId, { msgId: m.id, threadId, threadType, icon }); }
    catch (e: any) { Alert.alert('Lỗi', e.message); }
  };
  const openForward = (items: Message[]) => {
    const m = items[0];
    const mt = (m.msg_type || '').toLowerCase();
    const preview = items.length > 1 ? `🖼️ ${items.length} ảnh`
      : mt.includes('video') ? '🎥 Video' : (mt.includes('photo') || mt.includes('image')) ? '🖼️ Hình ảnh' : m.content;
    const thumbs = items.map(imgOf).filter(Boolean) as string[];
    navigation.navigate('Forward', { msgIds: items.map((x) => x.id), text: items.length === 1 ? m.content : undefined, preview, thumbs });
  };

  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<any>(null);
  const showToast = (t: string) => {
    setToast(t); clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1800);
  };

  // Luu vao My Documents (Cloud cua toi) = chuyen tiep toi hoi thoai do
  const cloud = useCloudThread();
  const isCloudThread = cloud?.id === threadId;
  const saveToCloud = async (items: Message[]) => {
    try {
      if (!getThreads().loaded) await reloadThreads();
      const target = getThreads().cloud;
      if (!target) { Alert.alert('Chưa thấy My Documents', 'Tài khoản này chưa có hội thoại My Documents. Mở Zalo trên điện thoại, gửi thử 1 tin vào My Documents rồi thử lại.'); return; }
      showToast('Đang lưu vào My Documents…');
      await api.forwardMessage(accId, { msgIds: items.map((x) => x.id), text: items.length === 1 ? items[0].content ?? undefined : undefined, targets: [{ id: target.id, type: target.type }] });
      showToast('Đã lưu vào My Documents');
    } catch (e: any) {
      setToast(null);
      Alert.alert('Không lưu được', e.message);
    }
  };

  // --- Phim tat: gui nhanh / them tin dang giu vao phim tat ---
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [pickFor, setPickFor] = useState<Message[] | null>(null);
  const sendShortcut = async (sc: Shortcut) => {
    showToast(`Đang gửi "${sc.name}"…`);
    try { await api.sendShortcut(accId, sc.id, { threadId, threadType }); showToast(`Đã gửi "${sc.name}"`); }
    catch (e: any) { setToast(null); Alert.alert('Không gửi được', e.message); }
  };
  const addToShortcut = async (sc: Shortcut) => {
    const items = pickFor; setPickFor(null);
    if (!items) return;
    showToast(`Đang thêm vào "${sc.name}"…`);
    try {
      const r = await api.addShortcutItems(sc.id, { accountId: accId, msgIds: items.map((x) => x.id) });
      showToast(r.added ? `Đã thêm ${r.added} mục vào "${sc.name}"` : 'Không có gì để thêm');
      if (r.skipped) Alert.alert('Có tin không thêm được', `${r.skipped} tin bị bỏ qua (vd. video đồng bộ từ điện thoại không còn link). Hãy gửi lại video đó vào My Documents rồi thêm.`);
    } catch (e: any) { setToast(null); Alert.alert('Không thêm được', e.message); }
  };
  const undo = async (m: Message) => {
    try { await api.undoMessage(accId, { msgId: m.id, threadId, threadType }); }
    catch (e: any) { Alert.alert('Không thu hồi được', e.message); }
  };

  // ---- Menu nhan giu: sao chep / ghim / nhac hen / chon nhieu / xoa o may nay ----
  const [pins, setPins] = useState<Pin[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string> | null>(null); // null = khong o che do chon nhieu
  useEffect(() => {
    loadPins(accId, threadId).then(setPins);
    loadHidden(accId).then((ids) => { if (ids.size) setHidden(ids); });
  }, [accId, threadId]);
  const doCopy = async (items: Message[]) => {
    try { showToast((await copyMessages(items)) ? (items.length > 1 ? `Đã sao chép ${items.length} tin` : 'Đã sao chép') : 'Không có chữ để sao chép'); }
    catch (e: any) { Alert.alert('Không sao chép được', e.message); }
  };
  const isPinned = (id: string) => pins.some((p) => p.id === id);
  const togglePin = async (m: Message) => {
    const was = isPinned(m.id);
    const next = was ? pins.filter((p) => p.id !== m.id)
      : [{ id: m.id, text: textOf(m).slice(0, 200) || '[đính kèm]', ts: m.ts, sender: m.is_self ? 'Bạn' : m.sender_name || name || '' }, ...pins];
    setPins(next); await savePins(accId, threadId, next);
    showToast(was ? 'Đã bỏ ghim' : 'Đã ghim tin nhắn');
  };
  const hideMessages = (items: Message[]) => {
    if (!items.length) return;
    const go = async () => {
      const next = new Set(hidden); items.forEach((x) => next.add(x.id));
      setHidden(next); setSelected(null); await saveHidden(accId, next);
      showToast(items.length > 1 ? `Đã xoá ${items.length} tin ở máy này` : 'Đã xoá ở máy này');
    };
    Alert.alert('Xoá ở máy này?', `${items.length > 1 ? `${items.length} tin` : 'Tin này'} sẽ bị ẩn trên máy này. Zalo thật và người khác vẫn thấy.`, [
      { text: 'Huỷ', style: 'cancel' }, { text: 'Xoá', style: 'destructive', onPress: go },
    ]);
  };
  const askRemind = (m: Message) => {
    const after = (min: number) => new Date(Date.now() + min * 60000);
    const tomorrow8 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d; };
    const set = async (d: Date, label: string) => {
      try { await remindAt(d, name || 'Zalo', m); showToast(`Sẽ nhắc ${label}`); }
      catch (e: any) { Alert.alert('Không đặt nhắc hẹn được', e.message); }
    };
    Alert.alert('Nhắc hẹn', 'Nhắc lại tin nhắn này sau:', [
      { text: '15 phút', onPress: () => set(after(15), 'sau 15 phút') },
      { text: '1 giờ', onPress: () => set(after(60), 'sau 1 giờ') },
      { text: '8:00 sáng mai', onPress: () => set(tomorrow8(), 'lúc 8:00 sáng mai') },
    ], { cancelable: true });
  };
  // Tin trong album -> cac nut ap dung cho ca album (giong Zalo)
  const sheetItems = (): Message[] => (actionTarget ? (actionAlbum && actionAlbum.length > 1 ? actionAlbum : [actionTarget]) : []);
  const sheetPreview = () => {
    const items = sheetItems(); const m = items[0];
    if (!m) return '';
    if (items.length > 1) return `🖼️ ${items.length} ảnh`;
    const t = (m.msg_type || '').toLowerCase();
    if (t.includes('video')) return '🎥 Video';
    if (t.includes('photo') || t.includes('image')) return '🖼️ Hình ảnh';
    return textOf(m) || '[đính kèm]';
  };
  const sheetActions = (): SheetAction[] => {
    const m = actionTarget; if (!m) return [];
    const items = sheetItems(); const album = items.length > 1;
    const recalled = m.msg_type === 'recalled';
    const send = canSend(accId) && !recalled;
    const a: SheetAction[] = [];
    const add = (key: string, icon: string, label: string, color: string, fn: () => void) => a.push({ key, icon, label, color, onPress: () => { closeSheet(); fn(); } });
    if (send) add('reply', 'arrow-undo-outline', 'Trả lời', '#7C5CFC', () => setReplyTo(m));
    if (send) add('fwd', 'arrow-redo-outline', album ? `Chuyển tiếp ${items.length} ảnh` : 'Chuyển tiếp', colors.primary, () => openForward(items));
    if (send && album) add('fwd1', 'image-outline', 'Chuyển tiếp ảnh này', colors.primary, () => openForward([m]));
    if (send && !isCloudThread) add('cloud', 'cloud-upload-outline', 'Lưu My Documents', '#0EA5E9', () => saveToCloud(items));
    if (send && m.is_self) add('undo', 'refresh-circle-outline', 'Thu hồi', '#F97316', () => undo(m));
    if (!recalled) add('copy', 'copy-outline', 'Sao chép', colors.primary, () => doCopy(items));
    if (!recalled) add('pin', isPinned(m.id) ? 'pin' : 'pin-outline', isPinned(m.id) ? 'Bỏ ghim' : 'Ghim', '#F97316', () => togglePin(m));
    if (!recalled) add('remind', 'alarm-outline', 'Nhắc hẹn', '#DC2626', () => askRemind(m));
    add('multi', 'checkmark-done-circle-outline', 'Chọn nhiều', colors.primary, () => setSelected(new Set(items.map((x) => x.id))));
    if (isAdmin && !recalled) add('sc', 'flash-outline', 'Tạo tin nhắn nhanh', colors.primary, () => setPickFor(items));
    if (hasRealText(m)) {
      add('tr', 'language-outline', 'Dịch', colors.primary, () => translate(m));
      add('tts', 'volume-high-outline', 'Đọc văn bản', '#7C5CFC', () => speak(m));
    }
    add('info', 'information-circle-outline', 'Chi tiết', colors.textMuted, () => Alert.alert('Chi tiết tin nhắn', detailText(m, name)));
    add('del', 'trash-outline', 'Xoá ở máy này', colors.danger, () => hideMessages(items));
    return a;
  };
  const selectedMsgs = () => (selected ? messages.filter((m) => selected.has(m.id)) : []);

  // ---- Cac dong ----
  const rowsRef = useRef<Row[]>([]);
  const rows = useMemo(
    () => buildRows(hidden.size ? messages.filter((m) => !hidden.has(m.id)) : messages, threadType === 'group', rowsRef.current),
    [messages, hidden, threadType],
  );
  useLayoutEffect(() => { rowsRef.current = rows; }, [rows]);

  // Cuon toi 1 tin. Dong o xa chua do duoc chieu cao -> FlatList bao loi, xem onScrollToIndexFailed
  const scrollTries = useRef(0);
  const scrollToMessage = (id: string, animated = true) => {
    const index = rowsRef.current.findIndex((r) => rowMessages(r).some((m) => m.id === id));
    scrollTries.current = 0;
    if (index >= 0) listRef.current?.scrollToIndex({ index, viewPosition: 0.4, animated });
    return index >= 0;
  };

  // Mo tu ket qua tim kiem / cham khung trich dan: tai lui toi tin can xem (neu chua co), cuon toi va nhay sang
  const [flashId, setFlashId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ id: string; ts?: number | null } | null>(focusMsgId ? { id: focusMsgId, ts: focusTs } : null);
  const focusBusy = useRef(false);
  useEffect(() => {
    if (!focus || focusBusy.current || !messages.length) return;
    jumping.current = true;
    if (messages.some((m) => m.id === focus.id)) {
      setFocus(null); setFlashId(focus.id);
      const opening = focus.id === focusMsgId; // vua mo man nay tu ket qua tim kiem -> hien thang tin do, khong cuon tu tu
      setTimeout(() => scrollToMessage(focus.id, !opening), opening ? 100 : 350);
      setTimeout(() => setFlashId(null), 2600);
      return;
    }
    const notFound = () => { setFocus(null); Alert.alert('Không tìm thấy tin gốc', 'Tin này đã bị xoá / thu hồi, hoặc cũ hơn phần tin đã đồng bộ về máy chủ.'); };
    focusBusy.current = true;
    (async () => {
      // Tai tung khuc lon roi moi ve 1 lan (truoc day cu 200 tin lai ve lai ca danh sach)
      let older: Message[] = []; let from = messages[0].ts;
      while (!focus.ts || from >= focus.ts) { // da tai qua moc thoi gian ma khong thay -> khong con
        const page = await api.listMessages(accId, threadId, { limit: 1000, before: from });
        if (!page.length) break;
        older = [...page, ...older]; from = page[0].ts;
        const at = page.findIndex((m) => m.id === focus.id);
        if (at < 0) continue;
        noMoreOlder.current = false; focusBusy.current = false;
        // Chi chua lai 20 tin truoc no: tin can xem nam gan dau danh sach nen cuon toi duoc ngay. Cuon len thi tai tiep.
        setMessages((prev) => addMessages(prev, older.slice(Math.max(0, at - 20))));
        return;
      }
      notFound();
    })().catch((e) => { setFocus(null); Alert.alert('Không tải được tin cũ', e.message); }).finally(() => { focusBusy.current = false; });
  }, [messages, api, accId, threadId, focus, focusMsgId]);

  const jumpToPin = (p: Pin) => { if (!scrollToMessage(p.id)) Alert.alert(`Tin ghim · ${p.sender}`, p.text); };

  // Ham dua xuong tung dong phai giu nguyen qua moi lan ve, khong thi memo cua ChatRow vo tac dung
  const heart = useStable((m: Message) => react(m, 'HEART'));
  const forward = useStable(openForward);
  const act = useMemo<RowActions>(() => ({
    toggleStatus: (m) => setExpandedId((cur) => (cur === m.id ? null : m.id)),
    menu: (m, album) => { setActionAlbum(album); setActionTarget(m); },
    select: (ids) => setSelected((cur) => {
      if (!cur) return cur;
      const next = new Set(cur); const allOn = ids.every((id) => next.has(id));
      ids.forEach((id) => (allOn ? next.delete(id) : next.add(id)));
      return next;
    }),
    image: setImage, video: setVideoUrl, heart, forward,
    quote: (q) => { if (q.msgId) setFocus({ id: q.msgId, ts: q.ts }); },
  }), [heart, forward]);

  // Ham dua cho thanh nhap (memo)
  const clearReply = useCallback(() => setReplyTo(null), []);
  const openStickers = useCallback(() => setShowStickers(true), []);
  const openShortcuts = useCallback(() => setShowShortcuts(true), []);

  const renderItem = useCallback(({ item }: { item: Row }) => {
    const m = item.type === 'msg' && item.id === expandedId ? item.message : null;
    const status = m ? hm(m.ts) + (m.is_self ? ` · ${m.ts <= seenUpToTs ? 'Đã xem' : m.ts <= deliveredUpToTs ? 'Đã nhận' : 'Đã gửi'}` : '') : null;
    const has = (test: (id: string) => boolean) => rowMessages(item).some((x) => test(x.id));
    return (
      <ChatRow row={item} status={status} act={act}
        flash={!!flashId && has((id) => id === flashId)}
        checked={selected ? !has((id) => !selected.has(id)) : null} />
    );
  }, [expandedId, seenUpToTs, deliveredUpToTs, flashId, selected, act]);

  return (
    <View style={styles.root}>
      {selected ? (
        <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
          <TouchableOpacity onPress={() => setSelected(null)} hitSlop={10} style={styles.hIcon}><Ionicons name="close" size={26} color="#fff" /></TouchableOpacity>
          <Text style={[styles.hName, { flex: 1 }]}>Đã chọn {selected.size}</Text>
          <TouchableOpacity onPress={() => setSelected(new Set(messages.filter((m) => !hidden.has(m.id)).map((m) => m.id)))} hitSlop={8} style={styles.hIcon}><Text style={styles.selAll}>Chọn tất cả</Text></TouchableOpacity>
        </View>
      ) : (
      <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={10} style={styles.hIcon}>
          <Ionicons name="chevron-back" size={28} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity style={styles.hInfo} onPress={() => navigation.navigate('ThreadInfo', { threadId, threadType, name, avatar })}>
          <Text style={styles.hName} numberOfLines={1}>{name || (threadType === 'group' ? 'Nhóm' : threadId)}</Text>
          {threadType === 'group' ? <Text style={styles.hStatus}>Nhóm</Text> : null}
        </TouchableOpacity>
        {isCloudThread ? null : (
          <>
            <TouchableOpacity onPress={() => onCall('audio')} hitSlop={8} style={styles.hIcon}><Ionicons name="call-outline" size={24} color="#fff" /></TouchableOpacity>
            <TouchableOpacity onPress={() => onCall('video')} hitSlop={8} style={styles.hIcon}><Ionicons name="videocam-outline" size={26} color="#fff" /></TouchableOpacity>
          </>
        )}
        <TouchableOpacity hitSlop={8} style={styles.hIcon} onPress={() => navigation.navigate('ThreadInfo', { threadId, threadType, name, avatar })}><Ionicons name="list-outline" size={27} color="#fff" /></TouchableOpacity>
      </View>
      )}

      {/* Tin da ghim (tren may nay) */}
      {pins.length && !selected ? (
        <TouchableOpacity style={styles.pinBar} onPress={() => jumpToPin(pins[0])} onLongPress={() => togglePin({ id: pins[0].id } as Message)}>
          <Ionicons name="pin" size={18} color="#F97316" />
          <View style={{ flex: 1 }}>
            <Text style={styles.pinTitle} numberOfLines={1}>Tin ghim{pins.length > 1 ? ` (${pins.length})` : ''} · {pins[0].sender}</Text>
            <Text style={styles.pinText} numberOfLines={1}>{pins[0].text}</Text>
          </View>
          {pins.length > 1 ? (
            <TouchableOpacity hitSlop={8} onPress={() => Alert.alert('Tin đã ghim', pins.map((p, i) => `${i + 1}. ${p.sender}: ${p.text}`).join('\n\n'))}><Text style={styles.pinMore}>Xem</Text></TouchableOpacity>
          ) : null}
          <TouchableOpacity hitSlop={8} onPress={() => togglePin({ id: pins[0].id } as Message)}><Ionicons name="close" size={18} color={colors.textMuted} /></TouchableOpacity>
        </TouchableOpacity>
      ) : null}

      <KeyboardAvoidingView style={styles.body} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={0}>
        <FlatList
          ref={listRef}
          data={rows}
          keyExtractor={keyOf}
          renderItem={renderItem}
          initialNumToRender={PAGE}
          contentContainerStyle={styles.list}
          onLayout={() => { if (!jumping.current) toEnd(); }} // ban phim / thanh tra loi lam khung thap di -> van o tin cuoi
          onContentSizeChange={(_w, h) => {
            const k = keepFrom.current;
            if (k && h > k.h) { keepFrom.current = null; listRef.current?.scrollToOffset({ offset: k.y + (h - k.h), animated: false }); }
            else if (!jumping.current) toEnd();
            contentH.current = h;
          }}
          maintainVisibleContentPosition={Platform.OS === 'web' ? undefined : { minIndexForVisible: 0 }}
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            const y = contentOffset.y;
            scrollY.current = y;
            if (y > 600) armed.current = true;
            if (armed.current) {
              // Dang doc tin cu (xa cuoi) -> khong tu keo xuong cuoi; quay ve gan cuoi -> lai bam theo tin moi
              const fromBottom = contentSize.height - layoutMeasurement.height - y;
              if (fromBottom > 250) jumping.current = true;
              else if (fromBottom < 60) jumping.current = false;
              if (y < 400) loadOlder();
            }
          }}
          scrollEventThrottle={100}
          onScrollToIndexFailed={({ index, averageItemLength }) => {
            // Cuon uoc chung toi gan do cho no ve ra, roi thu lai cho dung
            listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
            if (++scrollTries.current > 10) return;
            setTimeout(() => { if (index < rowsRef.current.length) listRef.current?.scrollToIndex({ index, viewPosition: 0.4, animated: false }); }, 100);
          }}
          onScrollBeginDrag={() => { jumping.current = true; }}
          onEndReached={() => { jumping.current = false; }}
          ListHeaderComponent={
            <View style={styles.loadOlderWrap}>
              {loadingOlder ? <ActivityIndicator color={colors.textMuted} /> : null}
            </View>
          }
        />

        {/* Thanh dang tra loi */}
        {replyTo ? (
          <View style={styles.replyBar}>
            <View style={styles.replyLine} />
            <View style={{ flex: 1 }}>
              <Text style={styles.replyTitle}>Đang trả lời {replyTo.is_self ? 'chính bạn' : (replyTo.sender_name || '')}</Text>
              <Text style={styles.replyContent} numberOfLines={1}>{replyTo.content || '[đính kèm]'}</Text>
            </View>
            <TouchableOpacity onPress={() => setReplyTo(null)} hitSlop={8}><Ionicons name="close" size={22} color={colors.textMuted} /></TouchableOpacity>
          </View>
        ) : null}

        {peerTyping ? (
          <View style={styles.typingBar}>
            <Text style={styles.typingText}>{name || 'Đối phương'} đang soạn tin</Text>
            <Text style={styles.typingDots}>• • •</Text>
          </View>
        ) : null}

        {selected ? (
          <View style={[styles.selBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
            {canSend(accId) ? <SelBtn icon="arrow-redo-outline" label="Chuyển tiếp" disabled={!selected.size} onPress={() => { const it = selectedMsgs(); setSelected(null); openForward(it); }} /> : null}
            <SelBtn icon="copy-outline" label="Sao chép" disabled={!selected.size} onPress={() => { doCopy(selectedMsgs()); setSelected(null); }} />
            {canSend(accId) && !isCloudThread ? <SelBtn icon="cloud-upload-outline" label="My Documents" disabled={!selected.size} onPress={() => { const it = selectedMsgs(); setSelected(null); saveToCloud(it); }} /> : null}
            <SelBtn icon="trash-outline" label="Xoá" danger disabled={!selected.size} onPress={() => hideMessages(selectedMsgs())} />
          </View>
        ) : !canSend(accId) ? (
          <View style={[styles.readOnlyBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
            <Ionicons name="eye-outline" size={18} color={colors.textMuted} />
            <Text style={styles.readOnlyText}>Bạn chỉ được xem Zalo này, không được gửi tin</Text>
          </View>
        ) : null}
        {canSend(accId) ? (
          <Composer api={api} accId={accId} threadId={threadId} threadType={threadType} replyToId={replyTo?.id} hidden={!!selected}
            onSent={clearReply} onStickers={openStickers} onShortcuts={openShortcuts} />
        ) : null}
      </KeyboardAvoidingView>

      {toast ? (
        <View pointerEvents="none" style={styles.toastWrap}><Text style={styles.toast}>{toast}</Text></View>
      ) : null}

      <MessageActionSheet
        message={actionTarget}
        preview={sheetPreview()}
        actions={sheetActions()}
        onClose={closeSheet}
        onReact={actionTarget && canSend(accId) && actionTarget.msg_type !== 'recalled' ? (icon) => { closeSheet(); react(actionTarget, icon); } : undefined}
      />

      <ShortcutPanel
        visible={showShortcuts}
        onClose={() => setShowShortcuts(false)}
        onSend={sendShortcut}
        onManage={() => (isAdmin ? navigation.navigate('Shortcuts') : Alert.alert('Phím tắt', 'Chỉ admin được thêm / sửa phím tắt.'))}
      />
      <ShortcutPicker visible={!!pickFor} count={pickFor?.length ?? 0} onClose={() => setPickFor(null)} onPick={addToShortcut} />

      <StickerPicker visible={showStickers} onClose={() => setShowStickers(false)} onSelect={onSelectSticker} />
      <VideoViewer url={videoUrl} onClose={() => setVideoUrl(null)} />
      <ImageViewer image={image} onClose={() => setImage(null)} />
    </View>
  );
}

function SelBtn({ icon, label, onPress, danger, disabled }: { icon: any; label: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  const c = disabled ? colors.textLight : danger ? colors.danger : colors.primary;
  return (
    <TouchableOpacity style={styles.selBtn} onPress={onPress} disabled={disabled}>
      <Ionicons name={icon} size={24} color={c} />
      <Text style={[styles.selBtnText, { color: c }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  flash: { backgroundColor: 'rgba(250,204,21,0.28)' },
  selRow: { flexDirection: 'row', alignItems: 'center' },
  selRowOn: { backgroundColor: 'rgba(0,104,255,0.08)' },
  selIcon: { paddingLeft: 8, paddingRight: 2 },
  selAll: { color: '#fff', fontSize: 15, fontWeight: '600' },
  selBar: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 10, backgroundColor: colors.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  selBtn: { alignItems: 'center', minWidth: 70 },
  selBtnText: { fontSize: 12.5, marginTop: 3, fontWeight: '600' },
  pinBar: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.bg, paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  pinTitle: { fontSize: 13, fontWeight: '700', color: colors.text },
  pinText: { fontSize: 13, color: colors.textMuted, marginTop: 1 },
  pinMore: { fontSize: 13, color: colors.primary, fontWeight: '600' },
  readOnlyBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: 12, backgroundColor: colors.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  readOnlyText: { fontSize: 14, color: colors.textMuted },
  toastWrap: { position: 'absolute', left: 0, right: 0, top: '45%', alignItems: 'center' },
  toast: { backgroundColor: 'rgba(0,0,0,0.78)', color: '#fff', fontSize: 14, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, overflow: 'hidden' },
  root: { flex: 1, backgroundColor: colors.chatBg },
  header: { backgroundColor: colors.headerBlue, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 10, gap: 10 },
  hIcon: { padding: 4 },
  hInfo: { flex: 1, marginLeft: 2 },
  hName: { color: '#fff', fontSize: 18, fontWeight: '600' },
  hStatus: { color: 'rgba(255,255,255,0.8)', fontSize: 12, marginTop: 1 },
  body: { flex: 1 },
  list: { paddingVertical: 10 },
  dayWrap: { alignItems: 'center', marginTop: 14, marginBottom: 8 },
  dayText: { backgroundColor: 'rgba(100,112,128,0.38)', color: '#fff', fontSize: 13, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, overflow: 'hidden' },
  albumSender: { fontSize: 12, color: colors.textMuted, marginLeft: 16, marginBottom: 2 },
  tapStatus: { fontSize: 11, color: colors.textMuted, paddingHorizontal: 14, paddingTop: 2, paddingBottom: 2 },
  tapStatusSelf: { textAlign: 'right' },
  tapStatusOther: { textAlign: 'left', marginLeft: 40 },
  typingBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: '#E8F1FF', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  typingText: { fontSize: 13, color: colors.primary, fontStyle: 'italic', fontWeight: '500' },
  typingDots: { fontSize: 13, color: colors.primary },
  loadOlderWrap: { paddingVertical: 8, alignItems: 'center' },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.bgMuted, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  replyLine: { width: 3, alignSelf: 'stretch', backgroundColor: colors.primary, borderRadius: 2 },
  replyTitle: { fontSize: 12, color: colors.primary, fontWeight: '600' },
  replyContent: { fontSize: 13, color: colors.textMuted, marginTop: 1 },
});
