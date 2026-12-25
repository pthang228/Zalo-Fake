import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { ApiClient } from '../api/client';
import { useApp } from '../state/AppContext';
import { getThreads, markThreadsRead, reloadThreads, useCloudThread } from '../state/threads';
import { MessageBubble } from '../components/MessageBubble';
import { AlbumBubble, fullOf, imgOf } from '../components/AlbumBubble';
import { Composer } from '../components/Composer';
import { KeyboardRoom } from '../components/KeyboardRoom';
import { ImageViewer, Viewing } from '../components/ImageViewer';
import { MessageActionSheet, SheetAction } from '../components/MessageActionSheet';
import { copyMessages, detailText, hasRealText, loadHidden, loadPins, Pin, remindAt, saveHidden, savePins, speak, textOf, translate } from '../chat/messageTools';
import { buildRows, Row, rowMessages } from '../chat/messageList';
import { mediaOf } from '../chat/media';
import { addOlder, keyOf, loadChat, loadOlder, patchAll, removeLocal, useChat } from '../chat/store';
import { quoteOf, resend, sendNow } from '../chat/outbox';
import { REACTION_OPTIONS } from '../reactions';
import { ShortcutPanel, ShortcutPicker } from '../components/Shortcuts';
import { StickerPicker } from '../components/StickerPicker';
import { VideoViewer } from '../components/VideoViewer';
import { colors } from '../theme';
import { hm, preview } from '../format';
import { useStable } from '../useStable';
import { Message, MessageQuote, Outgoing, Shortcut } from '../types';

interface RowActions {
  toggleStatus: (m: Message) => void; menu: (m: Message, album: Message[] | null) => void; select: (ids: string[]) => void;
  image: (m: Message) => void; video: (url: string) => void;
  heart: (m: Message) => void; forward: (items: Message[]) => void; quote: (q: MessageQuote) => void; failed: (items: Message[]) => void;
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
            onLongPress={(m) => act.menu(m, row.items)} onForward={() => act.forward(row.items)} onFailed={() => act.failed(row.items)} />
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
  const body = <View style={flash && styles.flash}>{inner}</View>; // phai co View: o cua danh sach dao nguoc xep con tu duoi len
  if (checked === null) return body;
  return (
    <TouchableOpacity activeOpacity={0.7} onPress={() => act.select(rowMessages(row).filter((m) => !m.state).map((m) => m.id))} style={[styles.selRow, checked && styles.selRowOn]}>
      <Ionicons name={checked ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={checked ? colors.primary : colors.textLight} style={styles.selIcon} />
      <View style={{ flex: 1 }} pointerEvents="none">{body}</View>
    </TouchableOpacity>
  );
});
const rowId = (r: Row) => r.id;
const indexOf = (list: Row[], msgId: string) => list.findIndex((r) => rowMessages(r).some((m) => m.id === msgId));

// Tin moi toi: dang o cuoi thi truot xuong theo, dang doc tin cu thi dung yen
const FOLLOW = { minIndexForVisible: 0, autoscrollToTopThreshold: 120 };
const STAY = { minIndexForVisible: 0 };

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
  const key = keyOf(accId, threadId);
  const { messages, seenTs, deliveredTs } = useChat(key); // co ngay ban luu tren may, may chu tra loi thi gop vao
  const [loaded, setLoaded] = useState(false);
  const [opening, setOpening] = useState(!!focusMsgId); // dang toi 1 tin cu: che danh sach toi khi dung cho, khong thay no chay
  const [older, setOlder] = useState<'loading' | 'failed' | null>(null);
  const [actionTarget, setActionTarget] = useState<Message | null>(null);
  const [actionAlbum, setActionAlbum] = useState<Message[] | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [peerTyping, setPeerTyping] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showStickers, setShowStickers] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [viewing, setViewing] = useState<Viewing | null>(null); // dang xem anh toan man hinh
  const listRef = useRef<FlatList>(null);
  const typingTimer = useRef<any>(null);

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

  const load = useCallback(async () => {
    try { await loadChat(api, accId, threadId); setLoaded(true); markSeen(); }
    catch { setOpening(false); /* mat mang: giu tin dang co, noi lai duoc thi tai lai */ }
  }, [api, accId, threadId, markSeen]);
  useEffect(() => { markThreadsRead([threadId]); load(); }, [threadId, load]);

  useEffect(() => subscribe((ev) => {
    if (ev.type === 'connected') { load(); return; }
    if (!('accountId' in ev) || ev.accountId !== accId) return;
    if (ev.type === 'history_synced') load();
    else if ((ev.type === 'message' || ev.type === 'history_message') && ev.message.thread_id === threadId && !ev.message.is_self) {
      markSeenSoon(); setPeerTyping(false);
    } else if (ev.type === 'typing' && ev.threadId === threadId) {
      setPeerTyping(true);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setPeerTyping(false), 4000);
    }
  }), [subscribe, accId, threadId, load, markSeenSoon]);

  // Tu tai tin cu khi cuon gan toi (khong can nut). Het tin thi thoi.
  const pullOlder = () => {
    const job = opening ? null : loadOlder(api, accId, threadId);
    if (!job) return;
    setOlder('loading');
    job.then(() => setOlder(null), () => setOlder('failed'));
  };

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

  // --- Gui: bong bong hien ngay, viec gui chay ngam ---
  const to = { accId, threadId, threadType };
  const send = useStable((items: Outgoing[]) => {
    const [first] = items;
    const reply = first.kind === 'text' ? replyTo : null;
    sendNow(to, first.kind === 'text' && reply ? [{ ...first, replyTo: reply.id }] : items, reply && quoteOf(reply, imgOf(reply)));
    if (reply) setReplyTo(null);
    setTimeout(toNewest, 0);
  });
  const askResend = useStable((items: Message[]) => {
    const failed = items.filter((m) => m.state === 'failed');
    if (!failed.length || !canSend(accId)) return;
    Alert.alert('Chưa gửi được', failed[0].error || 'Mất mạng giữa chừng', [
      { text: 'Đóng', style: 'cancel' },
      { text: 'Xoá', style: 'destructive', onPress: () => failed.forEach((m) => removeLocal(key, m.localId!)) },
      { text: 'Gửi lại', onPress: () => resend(to, failed) },
    ]);
  });

  // --- Hanh dong tren tin (long-press) ---
  const closeSheet = () => { setActionTarget(null); setActionAlbum(null); };
  const react = async (m: Message, icon: string) => {
    if (m.state) return;
    // Hien ngay, loi thi tra lai nhu cu
    const value = REACTION_OPTIONS.find((r) => r.name === icon)!.value; const before = m.reactions;
    patchAll(accId, m.id, { reactions: { ...before, [value]: [...new Set([...(before?.[value] ?? []), accId])] } });
    try { await api.reactMessage(accId, { msgId: m.id, threadId, threadType, icon }); }
    catch (e: any) { patchAll(accId, m.id, { reactions: before }); Alert.alert('Lỗi', e.message); }
  };
  const openForward = (all: Message[]) => {
    const items = all.filter((x) => !x.state); const m = items[0];
    if (!m) return;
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
    if (t.includes('sticker')) return 'Sticker';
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
  const selectedMsgs = () => messages.filter((m) => selected?.has(m.id));

  // ---- Cac dong ----
  const rowsRef = useRef<Row[]>([]);
  const rows = useMemo(
    () => buildRows(hidden.size ? messages.filter((m) => !hidden.has(m.id)) : messages, threadType === 'group', rowsRef.current),
    [messages, hidden, threadType],
  );
  useLayoutEffect(() => { rowsRef.current = rows; }, [rows]);
  // Danh sach dao nguoc: tin moi nhat o dau va luon nam sat duoi. cut: chi ve tu dong nay tro len (xem goTo, showNewer)
  const [cut, setCut] = useState<string | null>(null);
  const [jump, setJump] = useState(0);
  const data = useMemo(() => {
    if (opening && !jump) return [];
    const at = cut ? rows.findIndex((r) => r.id === cut) : -1;
    return (at < 0 ? [...rows] : rows.slice(0, at + 1)).reverse();
  }, [rows, cut, opening, jump]);
  const dataRef = useRef(data);
  useLayoutEffect(() => { dataRef.current = data; }, [data]);

  const scrollY = useRef(0);
  const [away, setAway] = useState(false); // dang doc tin cu -> hien nut ve tin moi nhat
  const toNewest = () => {
    const near = !cut && scrollY.current < 3000;
    setCut(null);
    setTimeout(() => listRef.current?.scrollToOffset({ offset: 0, animated: near }), 0);
  };
  // Sap het khuc dang ve -> noi them 20 dong moi hon vao duoi. Cho dang doc dung yen: dien thoai nho STAY,
  // trinh duyet tu giu mien la khong dung sat mep
  const growing = useRef(false);
  const showNewer = useStable(() => {
    if (!cut || opening || growing.current || scrollY.current > 800) return;
    growing.current = true;
    if (Platform.OS === 'web' && scrollY.current < 1) listRef.current?.scrollToOffset({ offset: 1, animated: false });
    setAway(true); setCut(rows[rows.findIndex((r) => r.id === cut) + 20]?.id ?? null);
    setTimeout(() => { growing.current = false; showNewer(); }, 150);
  });

  // Toi 1 tin da co trong rows. Dong do da ve roi thi cuon toi. O xa thi dung lai danh sach ngay quanh no
  // (phan moi hon noi dan vao khi cuon xuong) -> khong phai ve lan luot ca tram dong tu tin moi nhat len
  const missed = useRef(false);
  const scrollTo = (id: string, animated: boolean) => {
    const index = indexOf(dataRef.current, id);
    missed.current = index < 0;
    if (index >= 0) listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated });
    return !missed.current; // onScrollToIndexFailed: dong do chua ve
  };
  const goTo = (id: string): boolean => {
    const at = indexOf(rowsRef.current, id);
    if (at < 0) { setOpening(false); return false; }
    if (!opening && scrollTo(id, true)) return true;
    setOpening(true); setAway(true); setJump((n) => n + 1);
    setCut(rowsRef.current[at + 16]?.id ?? null);
    let tries = 20;
    const settle = () => {
      if (!scrollTo(id, false) && --tries) setTimeout(settle, 50);
      else setOpening(false);
    };
    setTimeout(settle, 50);
    return true;
  };

  // Mo tu ket qua tim kiem / cham khung trich dan: tai lui toi tin can xem (neu chua co), toi do va nhay sang
  const [flashId, setFlashId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ id: string; ts?: number | null } | null>(focusMsgId ? { id: focusMsgId, ts: focusTs } : null);
  const focusBusy = useRef(false);
  const waiting = opening && !loaded; // ban luu tren may co the thieu khuc giua -> cho may chu tra loi da
  useEffect(() => {
    if (!focus || focusBusy.current || waiting || !messages.length) return;
    if (messages.some((m) => m.id === focus.id)) {
      setFocus(null); setFlashId(focus.id);
      goTo(focus.id);
      setTimeout(() => setFlashId(null), 2600);
      return;
    }
    const giveUp = (title: string, text: string) => { setFocus(null); setOpening(false); Alert.alert(title, text); };
    focusBusy.current = true;
    (async () => {
      // Tai tung khuc lon roi moi ve 1 lan
      let found: Message[] = []; let from = messages[0].ts;
      while (!focus.ts || from >= focus.ts) { // da tai qua moc thoi gian ma khong thay -> khong con
        const page = await api.listMessages(accId, threadId, { limit: 1000, before: from });
        if (!page.length) break;
        found = [...page, ...found]; from = page[0].ts;
        const at = page.findIndex((m) => m.id === focus.id);
        if (at < 0) continue;
        focusBusy.current = false;
        addOlder(key, found.slice(Math.max(0, at - 20))); // chi them 20 tin truoc no; cuon len thi tai tiep
        return;
      }
      giveUp('Không tìm thấy tin gốc', 'Tin này đã bị xoá / thu hồi, hoặc cũ hơn phần tin đã đồng bộ về máy chủ.');
    })().catch((e) => giveUp('Không tải được tin cũ', e.message)).finally(() => { focusBusy.current = false; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, api, accId, threadId, key, focus, waiting]);

  const jumpToPin = (p: Pin) => { if (!goTo(p.id)) Alert.alert(`Tin ghim · ${p.sender}`, p.text); };

  // Ham dua xuong tung dong phai giu nguyen qua moi lan ve, khong thi memo cua ChatRow vo tac dung
  const heart = useStable((m: Message) => react(m, 'HEART'));
  const forward = useStable(openForward);
  const act = useMemo<RowActions>(() => ({
    toggleStatus: (m) => (m.state === 'failed' ? askResend([m]) : setExpandedId((cur) => (cur === m.id ? null : m.id))),
    menu: (m, album) => {
      if (m.state) { askResend(album ?? [m]); return; } // chua co tin that -> chua lam gi khac duoc
      setActionAlbum(album && album.filter((x) => !x.state)); setActionTarget(m);
    },
    select: (ids) => setSelected((cur) => {
      if (!cur) return cur;
      const next = new Set(cur); const allOn = ids.every((id) => next.has(id));
      ids.forEach((id) => (allOn ? next.delete(id) : next.add(id)));
      return next;
    }),
    // Mo 1 anh: kem moi anh khac dang co trong hoi thoai de vuot qua lai
    image: (m) => {
      const list = rowsRef.current.flatMap(rowMessages).filter((x) => x.msg_type !== 'recalled' && mediaOf(x).kind === 'image')
        .map((x) => ({ id: x.id, thumb: imgOf(x)!, full: fullOf(x)! })).filter((x) => x.full);
      const at = list.findIndex((x) => x.id === m.id);
      if (at >= 0) setViewing({ list, at });
    },
    video: setVideoUrl, heart, forward, failed: askResend,
    quote: (q) => { if (q.msgId) setFocus({ id: q.msgId, ts: q.ts }); },
  }), [heart, forward, askResend]);

  // Ham dua cho thanh nhap (memo)
  const openStickers = useCallback(() => setShowStickers(true), []);
  const openShortcuts = useCallback(() => setShowShortcuts(true), []);
  const closeViewer = useCallback(() => setViewing(null), []);

  const renderItem = useCallback(({ item }: { item: Row }) => {
    const m = item.type === 'msg' && item.message.id === expandedId ? item.message : null;
    const status = m ? hm(m.ts) + (m.is_self ? ` · ${m.state === 'sending' ? 'Đang gửi' : m.ts <= seenTs ? 'Đã xem' : m.ts <= deliveredTs ? 'Đã nhận' : 'Đã gửi'}` : '') : null;
    const has = (test: (id: string) => boolean) => rowMessages(item).some((x) => test(x.id));
    return (
      <ChatRow row={item} status={status} act={act}
        flash={!!flashId && has((id) => id === flashId)}
        checked={selected ? !has((id) => !selected.has(id)) : null} />
    );
  }, [expandedId, seenTs, deliveredTs, flashId, selected, act]);

  return (
    <View style={styles.root}>
      {selected ? (
        <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
          <TouchableOpacity onPress={() => setSelected(null)} hitSlop={10} style={styles.hIcon}><Ionicons name="close" size={26} color="#fff" /></TouchableOpacity>
          <Text style={[styles.hName, { flex: 1 }]}>Đã chọn {selected.size}</Text>
          <TouchableOpacity onPress={() => setSelected(new Set(messages.filter((m) => !m.state && !hidden.has(m.id)).map((m) => m.id)))} hitSlop={8} style={styles.hIcon}><Text style={styles.selAll}>Chọn tất cả</Text></TouchableOpacity>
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

      <KeyboardRoom style={styles.body}>
        <View style={styles.body}>
          <FlatList
            key={jump}
            ref={listRef}
            data={data}
            inverted
            keyExtractor={rowId}
            renderItem={renderItem}
            initialNumToRender={jump ? 30 : 14}
            windowSize={11}
            style={opening && styles.hide}
            contentContainerStyle={styles.list}
            maintainVisibleContentPosition={Platform.OS === 'web' ? undefined : away || cut ? STAY : FOLLOW}
            onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; setAway(!!cut || scrollY.current > 700); showNewer(); }}
            scrollEventThrottle={100}
            onScrollToIndexFailed={() => { missed.current = true; }}
            onEndReached={pullOlder}
            onEndReachedThreshold={1.5}
            keyboardDismissMode="on-drag"
            ListFooterComponent={older ? (
              <View style={styles.olderWrap}>
                {older === 'loading' ? <ActivityIndicator color={colors.textMuted} />
                  : <TouchableOpacity onPress={pullOlder}><Text style={styles.olderFailed}>Chưa tải được tin cũ. Chạm để thử lại</Text></TouchableOpacity>}
              </View>
            ) : null}
          />
          {focus || opening || (!loaded && !messages.length) ? <View pointerEvents="none" style={styles.wait}><ActivityIndicator color={colors.textMuted} /></View> : null}
          {away && !opening ? (
            <TouchableOpacity style={styles.toNewest} onPress={toNewest} hitSlop={8}><Ionicons name="chevron-down" size={24} color={colors.primary} /></TouchableOpacity>
          ) : null}
        </View>

        {/* Thanh dang tra loi */}
        {replyTo ? (
          <View style={styles.replyBar}>
            <View style={styles.replyLine} />
            <View style={{ flex: 1 }}>
              <Text style={styles.replyTitle}>Đang trả lời {replyTo.is_self ? 'chính bạn' : (replyTo.sender_name || '')}</Text>
              <Text style={styles.replyContent} numberOfLines={1}>{preview(replyTo.content) || '[đính kèm]'}</Text>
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
          <Composer api={api} accId={accId} threadId={threadId} threadType={threadType} hidden={!!selected}
            onSend={send} onStickers={openStickers} onShortcuts={openShortcuts} />
        ) : null}
      </KeyboardRoom>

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

      <Once when={showShortcuts}>
        <ShortcutPanel
          visible={showShortcuts}
          onClose={() => setShowShortcuts(false)}
          onSend={sendShortcut}
          onManage={() => (isAdmin ? navigation.navigate('Shortcuts') : Alert.alert('Phím tắt', 'Chỉ admin được thêm / sửa phím tắt.'))}
        />
      </Once>
      <Once when={!!pickFor}>
        <ShortcutPicker visible={!!pickFor} count={pickFor?.length ?? 0} onClose={() => setPickFor(null)} onPick={addToShortcut} />
      </Once>
      <Once when={showStickers}>
        <StickerPicker visible={showStickers} onClose={() => setShowStickers(false)}
          onSelect={({ url, ...sticker }) => send([{ kind: 'sticker', sticker, url }])} />
      </Once>
      <Once when={!!videoUrl}><VideoViewer url={videoUrl} onClose={() => setVideoUrl(null)} /></Once>
      <Once when={!!viewing}><ImageViewer viewing={viewing} onClose={closeViewer} /></Once>
    </View>
  );
}

// Bang chi dung khi can: chua mo lan nao thi khong dung len -> mo chat nhe hon. Da mo roi thi giu lai de dong con truot xuong
function Once({ when, children }: { when: boolean; children: React.ReactNode }) {
  const seen = useRef(false);
  if (when) seen.current = true;
  return seen.current ? children : null;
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
  list: { paddingVertical: 10, flexGrow: 1, justifyContent: 'flex-end' }, // danh sach dao nguoc: flex-end = it tin thi nam tren cung
  hide: { opacity: 0 },
  wait: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  toNewest: { position: 'absolute', right: 14, bottom: 14, width: 42, height: 42, borderRadius: 21, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 3 },
  dayWrap: { alignItems: 'center', marginTop: 14, marginBottom: 8 },
  dayText: { backgroundColor: 'rgba(100,112,128,0.38)', color: '#fff', fontSize: 13, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, overflow: 'hidden' },
  albumSender: { fontSize: 12, color: colors.textMuted, marginLeft: 16, marginBottom: 2 },
  tapStatus: { fontSize: 11, color: colors.textMuted, paddingHorizontal: 14, paddingTop: 2, paddingBottom: 2 },
  tapStatusSelf: { textAlign: 'right' },
  tapStatusOther: { textAlign: 'left', marginLeft: 40 },
  typingBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: '#E8F1FF', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  typingText: { fontSize: 13, color: colors.primary, fontStyle: 'italic', fontWeight: '500' },
  typingDots: { fontSize: 13, color: colors.primary },
  olderWrap: { paddingVertical: 10, alignItems: 'center' },
  olderFailed: { fontSize: 13, color: colors.textMuted },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.bgMuted, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  replyLine: { width: 3, alignSelf: 'stretch', backgroundColor: colors.primary, borderRadius: 2 },
  replyTitle: { fontSize: 12, color: colors.primary, fontWeight: '600' },
  replyContent: { fontSize: 13, color: colors.textMuted, marginTop: 1 },
});
