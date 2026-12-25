import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import type { ApiClient } from '../api/client';
import { useApp } from '../state/AppContext';
import { cardShadow, colors } from '../theme';
import { dots, hm, pad2 as pad, WEEKDAY } from '../format';
import DatePickerModal from '../components/DatePickerModal';
import { CalendarResp, IrregularShift, PayStatus } from '../types';

const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (date: string, n: number) => { const d = new Date(`${date}T00:00:00`); d.setDate(d.getDate() + n); return iso(d); };
const dayTitle = (date: string) => { const d = new Date(`${date}T00:00:00`); return `${WEEKDAY[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const money = (n?: number | null) => (n == null ? '' : `${dots(n)}đ`);
const BOOKED = 'Đã đặt';
const FREE = 'Trống';
const PAY_COLOR: Record<PayStatus, string> = { hold: '#F59E0B', deposit: '#0068FF', paid: '#16A34A', cancelled: '#9CA3AF' };

// Lay san lich hom nay luc app ranh -> bam vao tab la thay ngay. Chi dung cho lan ve dau tien, vao tab van tai ban moi
let ahead: { api: ApiClient; day: string; at: number; data: CalendarResp } | null = null;
export async function warmCalendar(api: ApiClient) {
  const day = iso(new Date());
  ahead = { api, day, at: Date.now(), data: await api.calendar(addDays(day, -1), addDays(day, 1)) };
}

// Lich phong theo NGAY: ca co dinh (dong bo Google Sheets) + ca bat quy tac (chung cong ty)
export function CalendarScreen() {
  const { api, subscribe, me, isAdmin } = useApp();
  const insets = useSafeAreaInsets();
  const [date, setDate] = useState(iso(new Date()));
  const [picking, setPicking] = useState(false);
  const [data, setData] = useState<CalendarResp | null>( // 3 ngay: hom truoc, ngay dang xem, hom sau
    () => (ahead && ahead.api === api && ahead.day === date && Date.now() - ahead.at < 5 * 60000 ? ahead.data : null));
  const [loading, setLoading] = useState(false);
  const [busyCell, setBusyCell] = useState<string | null>(null);
  const [editing, setEditing] = useState<Partial<IrregularShift> | null>(null);

  const seq = useRef(0);
  const hasData = useRef(!!data);
  // Tai kem hom truoc + hom sau -> bam sang ngay ben canh la thay ngay, roi lam moi ngam
  const load = useCallback(async (byUser = false) => {
    if (!api) return;
    const my = ++seq.current;
    const waiting = byUser || !hasData.current; // nguoi dung dang cho -> quay vong va bao loi; con lai thi im lang
    if (waiting) setLoading(true);
    try {
      const r = await api.calendar(addDays(date, -1), addDays(date, 1));
      if (my === seq.current) { hasData.current = true; setData(r); }
    } catch (e: any) { if (waiting) Alert.alert('Không tải được lịch', e.message); } finally { if (waiting) setLoading(false); }
  }, [api, date]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  // Ai do vua sua lich (tren app hay tren Sheets) / ca bat quy tac trong 3 ngay dang giu -> tai lai
  useEffect(() => subscribe((ev) => {
    const held = (d: string) => d >= addDays(date, -1) && d <= addDays(date, 1);
    if ((ev.type === 'calendar_changed' && ev.dates.some(held)) || (ev.type === 'irregular_changed' && held(ev.date))) load();
  }), [subscribe, date, load]);

  const toggleCell = (accountId: string, room: string, slot: number, label: string, cur: string) => {
    if (!api) return;
    const next = cur === BOOKED ? FREE : BOOKED;
    Alert.alert(`P${room} · ${label}`, `${dayTitle(date)}\nĐổi "${cur || 'trống'}" → "${next}"? (ghi luôn vào Google Sheets)`, [
      { text: 'Huỷ', style: 'cancel' },
      {
        text: next, onPress: async () => {
          const key = `${accountId}|${room}|${slot}`;
          setBusyCell(key);
          try { await api.setCalendarCell(accountId, { date, room, slot, status: next }); await load(); } catch (e: any) { Alert.alert('Không đổi được', e.message); } finally { setBusyCell(null); }
        },
      },
    ]);
  };

  const known = !!data && date >= data.from && date <= data.to; // nhay xa: chua co so lieu cua ngay nay
  const shifts = known ? data.irregular.filter((s) => s.date === date) : [];
  const placeName = (id: string) => data?.places.find((p) => p.id === id)?.name || id;
  const canEditShift = (s: IrregularShift) => isAdmin || s.created_by === me?.id;

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <Text style={styles.hTitle}>Lịch phòng</Text>
        <View style={styles.dateBar}>
          <TouchableOpacity onPress={() => setDate(addDays(date, -1))} hitSlop={10}><Ionicons name="chevron-back" size={24} color="#fff" /></TouchableOpacity>
          <TouchableOpacity onPress={() => setPicking(true)} style={{ flex: 1 }}>
            <Text style={styles.dateText}>{dayTitle(date)} <Ionicons name="calendar-outline" size={15} color="#fff" /></Text>
            <Text style={styles.todayLink}>{date === iso(new Date()) ? 'Hôm nay · chạm để chọn ngày' : 'Chạm để chọn ngày'}</Text>
          </TouchableOpacity>
          {date !== iso(new Date()) ? (
            <TouchableOpacity onPress={() => setDate(iso(new Date()))} style={styles.todayChip}><Text style={styles.todayChipText}>Hôm nay</Text></TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={() => setDate(addDays(date, 1))} hitSlop={10}><Ionicons name="chevron-forward" size={24} color="#fff" /></TouchableOpacity>
        </View>
      </View>
      <DatePickerModal visible={picking} value={date} onPick={setDate} onClose={() => setPicking(false)} />

      <ScrollView contentContainerStyle={{ paddingBottom: 100 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load(true)} />}>
        <View style={styles.legend}>
          <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#22C55E' }]} /><Text style={styles.legendText}>Trống</Text></View>
          <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#EF4444' }]} /><Text style={styles.legendText}>Đã đặt</Text></View>
          <Text style={[styles.legendText, { flex: 1, textAlign: 'right' }]}>Chạm ô để đổi</Text>
        </View>
        {/* ---- Ca co dinh theo tung co so ---- */}
        {(data?.accounts || []).map((acc) => (
          <View key={acc.id} style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>{acc.name || acc.id}</Text>
              {acc.calendar.link ? (
                <Text style={[styles.syncText, acc.calendar.last_error && { color: colors.danger }]} numberOfLines={1}>
                  {acc.calendar.last_error ? `⚠ ${acc.calendar.last_error}` : acc.calendar.last_sync ? `Sheets ✓ ${hm(acc.calendar.last_sync)}` : 'Đang đồng bộ…'}
                </Text>
              ) : null}
            </View>
            {!acc.calendar.link ? (
              <Text style={styles.empty}>{isAdmin ? 'Chưa gắn file lịch Google Sheets. Vào Cá nhân → Quản lý → Zalo & lịch.' : 'Admin chưa gắn file lịch cho cơ sở này.'}</Text>
            ) : !acc.rooms.length ? (
              <Text style={styles.empty}>Chưa đọc được phòng từ file lịch (cần trang "Lịch Tháng {date.slice(5, 7).replace(/^0/, '')}/{date.slice(0, 4)}").</Text>
            ) : acc.rooms.map((r) => (
              <View key={r.room} style={styles.roomRow}>
                <Text style={styles.roomName}>P{r.room}</Text>
                <View style={styles.slots}>
                  {r.slots.map((s) => {
                    const st = acc.days[date]?.[r.room]?.[s.slot] ?? '';
                    const booked = st === BOOKED;
                    const key = `${acc.id}|${r.room}|${s.slot}`;
                    return (
                      <TouchableOpacity key={s.slot} style={[styles.slot, booked ? styles.slotBooked : styles.slotFree]} disabled={!acc.can_edit || busyCell === key}
                        onPress={() => toggleCell(acc.id, r.room, s.slot, s.label, st)}>
                        {busyCell === key ? <ActivityIndicator size="small" color={booked ? '#DC2626' : '#16A34A'} /> : (
                          <>
                            <Text style={styles.slotLabel} numberOfLines={2}>{s.label}</Text>
                            <Text style={[styles.slotStatus, booked && styles.slotStatusBooked, !st && { color: colors.textLight }]}>{st || '—'}</Text>
                          </>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        ))}

        {/* ---- Ca bat quy tac trong ngay ---- */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>Ca bất quy tắc ({shifts.length})</Text>
            <TouchableOpacity style={styles.addBtn} disabled={!data?.places.length}
              onPress={() => setEditing({ date, account_id: data?.places[0]?.id, room: data?.places[0]?.rooms[0] || '', start: '', end: '', pay_status: 'hold' })}>
              <Ionicons name="add" size={18} color="#fff" /><Text style={styles.addText}>Thêm ca</Text>
            </TouchableOpacity>
          </View>
          {!shifts.length ? <Text style={styles.empty}>{known ? 'Chưa có ca bất quy tắc nào ngày này.' : 'Đang tải…'}</Text> : shifts.map((s) => (
            <TouchableOpacity key={s.id} style={[styles.shift, { borderLeftColor: PAY_COLOR[s.pay_status] }]} onPress={() => (canEditShift(s) ? setEditing(s) : Alert.alert('Chỉ xem', `Ca do ${s.created_by_name || 'người khác'} ghi. Chỉ người ghi hoặc admin được sửa.`))}>
              <View style={styles.shiftTop}>
                <Text style={styles.shiftTime}>{s.start}–{s.end}{s.overnight ? ' (+1)' : ''}</Text>
                <Text style={styles.shiftPlace}>{placeName(s.account_id)} · P{s.room}</Text>
                <View style={[styles.pill, { backgroundColor: PAY_COLOR[s.pay_status] }]}><Text style={styles.pillText}>{s.pay_label}</Text></View>
              </View>
              {s.customer || s.phone ? <Text style={styles.shiftLine}>{[s.customer, s.phone].filter(Boolean).join(' · ')}</Text> : null}
              {s.price != null ? <Text style={styles.shiftLine}>{money(s.price)}{s.deposit ? ` · cọc ${money(s.deposit)}` : ''}</Text> : null}
              {s.note ? <Text style={styles.shiftNote}>{s.note}</Text> : null}
              {s.warnings.map((w) => <Text key={w} style={styles.warn}>⚠ {w}</Text>)}
              <Text style={styles.by}>Ghi bởi {s.created_by_name || '—'}{s.updated_by_name ? ` · sửa bởi ${s.updated_by_name}` : ''}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      {editing ? (
        <ShiftForm
          value={editing} places={data?.places || []} payStatus={data?.pay_status}
          onClose={() => setEditing(null)}
          onSaved={(s) => { setEditing(null); if (s.date !== date) setDate(s.date); else load(); if (s.warnings.length) Alert.alert('Đã lưu, nhưng cần xem lại', s.warnings.join('\n')); }}
          onCancelled={() => { setEditing(null); load(); }}
        />
      ) : null}
    </View>
  );
}

// Form them / sua ca bat quy tac
function ShiftForm({ value, places, payStatus, onClose, onSaved, onCancelled }: {
  value: Partial<IrregularShift>; places: CalendarResp['places']; payStatus?: CalendarResp['pay_status'];
  onClose: () => void; onSaved: (s: IrregularShift) => void; onCancelled: () => void;
}) {
  const { api } = useApp();
  const [v, setV] = useState<Partial<IrregularShift>>(value);
  const [price, setPrice] = useState(value.price != null ? String(value.price) : '');
  const [deposit, setDeposit] = useState(value.deposit != null ? String(value.deposit) : '');
  const [busy, setBusy] = useState(false);
  const [pickDate, setPickDate] = useState(false);
  const set = (k: keyof IrregularShift, x: any) => setV((o) => ({ ...o, [k]: x }));
  const place = places.find((p) => p.id === v.account_id);
  const rooms = useMemo(() => place?.rooms || [], [place]);
  const statuses = (['hold', 'deposit', 'paid'] as PayStatus[]);
  const fmtTimeInput = (t: string) => { const m = t.replace(/[^\d]/g, '').slice(0, 4); return m.length > 2 ? `${m.slice(0, m.length - 2)}:${m.slice(-2)}` : m; };

  const save = async () => {
    if (!api) return;
    if (!v.account_id || !v.room || !v.start || !v.end) return Alert.alert('Thiếu thông tin', 'Cần cơ sở, phòng, giờ bắt đầu và kết thúc');
    setBusy(true);
    const body: any = { account_id: v.account_id, date: v.date, room: v.room, start: v.start, end: v.end, customer: v.customer || null, phone: v.phone || null,
      price: price ? Number(price.replace(/[^\d]/g, '')) : null, deposit: deposit ? Number(deposit.replace(/[^\d]/g, '')) : null, pay_status: v.pay_status || 'hold', note: v.note || null };
    try { onSaved(v.id ? await api.updateIrregular(v.id, body) : await api.createIrregular(body)); } catch (e: any) { Alert.alert('Không lưu được', e.message); } finally { setBusy(false); }
  };
  const cancelShift = () => {
    if (!api || !v.id) return;
    Alert.alert('Huỷ ca này?', 'Ca vẫn được lưu trong nhật ký.', [{ text: 'Không', style: 'cancel' }, {
      text: 'Huỷ ca', style: 'destructive', onPress: async () => { try { await api.cancelIrregular(v.id!); onCancelled(); } catch (e: any) { Alert.alert('Lỗi', e.message); } },
    }]);
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bgMuted }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.formHead}>
          <TouchableOpacity onPress={onClose}><Text style={styles.formBtn}>Đóng</Text></TouchableOpacity>
          <Text style={styles.formTitle}>{v.id ? 'Sửa ca bất quy tắc' : 'Thêm ca bất quy tắc'}</Text>
          <TouchableOpacity onPress={save} disabled={busy}>{busy ? <ActivityIndicator /> : <Text style={[styles.formBtn, { fontWeight: '700' }]}>Lưu</Text>}</TouchableOpacity>
        </View>
        {/* Android: hop Modal khong biet ban phim dang mo -> chua san cho de cuon o cuoi len khoi ban phim */}
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: Platform.OS === 'android' ? 340 : 60 }} keyboardShouldPersistTaps="handled">
          <Text style={styles.fLabel}>Ngày</Text>
          <View style={styles.dateRow}>
            <TouchableOpacity onPress={() => set('date', addDays(v.date!, -1))} hitSlop={8}><Ionicons name="chevron-back" size={22} color={colors.primary} /></TouchableOpacity>
            <TouchableOpacity onPress={() => setPickDate(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={styles.fDate}>{dayTitle(v.date!)}</Text>
              <Ionicons name="calendar-outline" size={17} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => set('date', addDays(v.date!, 1))} hitSlop={8}><Ionicons name="chevron-forward" size={22} color={colors.primary} /></TouchableOpacity>
          </View>

          <DatePickerModal visible={pickDate} value={v.date!} onPick={(d) => set('date', d)} onClose={() => setPickDate(false)} />
          <Text style={styles.fLabel}>Cơ sở</Text>
          <View style={styles.chips}>
            {places.map((p) => (
              <TouchableOpacity key={p.id} style={[styles.chip, v.account_id === p.id && styles.chipOn]} onPress={() => setV((o) => ({ ...o, account_id: p.id, room: p.rooms[0] || '' }))}>
                <Text style={[styles.chipText, v.account_id === p.id && styles.chipTextOn]}>{p.name || p.id}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.fLabel}>Phòng</Text>
          {rooms.length ? (
            <View style={styles.chips}>
              {rooms.map((r) => (
                <TouchableOpacity key={r} style={[styles.chip, v.room === r && styles.chipOn]} onPress={() => set('room', r)}>
                  <Text style={[styles.chipText, v.room === r && styles.chipTextOn]}>P{r}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : <TextInput style={styles.fInput} value={v.room || ''} onChangeText={(t) => set('room', t)} placeholder="vd. 201" keyboardType="number-pad" />}

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fLabel}>Từ</Text>
              <TextInput style={styles.fInput} value={v.start || ''} onChangeText={(t) => set('start', fmtTimeInput(t))} placeholder="14:00" keyboardType="number-pad" maxLength={5} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fLabel}>Đến</Text>
              <TextInput style={styles.fInput} value={v.end || ''} onChangeText={(t) => set('end', fmtTimeInput(t))} placeholder="16:30" keyboardType="number-pad" maxLength={5} />
            </View>
          </View>
          <Text style={styles.fHint}>Giờ kết thúc nhỏ hơn giờ bắt đầu = qua đêm (vd 22:00 → 02:00).</Text>

          <Text style={styles.fLabel}>Khách</Text>
          <TextInput style={styles.fInput} value={v.customer || ''} onChangeText={(t) => set('customer', t)} placeholder="Tên khách" />
          <TextInput style={[styles.fInput, { marginTop: 8 }]} value={v.phone || ''} onChangeText={(t) => set('phone', t)} placeholder="SĐT / Zalo" keyboardType="phone-pad" />

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fLabel}>Giá</Text>
              <TextInput style={styles.fInput} value={price} onChangeText={setPrice} placeholder="150000" keyboardType="number-pad" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fLabel}>Đã cọc</Text>
              <TextInput style={styles.fInput} value={deposit} onChangeText={setDeposit} placeholder="0" keyboardType="number-pad" />
            </View>
          </View>

          <Text style={styles.fLabel}>Trạng thái tiền</Text>
          <View style={styles.chips}>
            {statuses.map((k) => (
              <TouchableOpacity key={k} style={[styles.chip, v.pay_status === k && { backgroundColor: PAY_COLOR[k], borderColor: PAY_COLOR[k] }]} onPress={() => set('pay_status', k)}>
                <Text style={[styles.chipText, v.pay_status === k && styles.chipTextOn]}>{payStatus?.[k] || k}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.fLabel}>Ghi chú</Text>
          <TextInput style={[styles.fInput, { minHeight: 70, textAlignVertical: 'top' }]} value={v.note || ''} onChangeText={(t) => set('note', t)} placeholder="vd. khách đến sớm 15 phút" multiline />

          {v.id ? (
            <TouchableOpacity style={styles.cancelBtn} onPress={cancelShift}><Text style={styles.cancelText}>Huỷ ca này</Text></TouchableOpacity>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgMuted },
  header: { backgroundColor: colors.headerBlue, paddingHorizontal: 14, paddingBottom: 14, borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
  hTitle: { color: '#fff', fontSize: 20, fontWeight: '700', marginBottom: 10 },
  dateBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 8 },
  dateText: { color: '#fff', fontSize: 16, fontWeight: '600', textAlign: 'center' },
  todayChip: { backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 12, paddingHorizontal: 9, paddingVertical: 4 },
  todayChipText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  todayLink: { color: 'rgba(255,255,255,0.8)', fontSize: 12, textAlign: 'center', marginTop: 1 },
  card: { backgroundColor: colors.bg, marginHorizontal: 12, marginTop: 12, borderRadius: 16, padding: 14, ...cardShadow },
  legend: { flexDirection: 'row', gap: 14, marginHorizontal: 16, marginTop: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 3 },
  legendText: { fontSize: 12.5, color: colors.textMuted },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  syncText: { fontSize: 12, color: colors.textMuted, flexShrink: 1 },
  empty: { fontSize: 13.5, color: colors.textMuted, paddingVertical: 6 },
  roomRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5, gap: 8 },
  roomName: { width: 46, fontSize: 13, fontWeight: '700', color: colors.primary, backgroundColor: colors.primarySoft, borderRadius: 8, paddingVertical: 4, textAlign: 'center', overflow: 'hidden' },
  slots: { flex: 1, flexDirection: 'row', gap: 6 },
  slot: { flex: 1, borderRadius: 10, paddingVertical: 7, paddingHorizontal: 4, alignItems: 'center', borderWidth: 1, minHeight: 50, justifyContent: 'center' },
  slotFree: { borderColor: '#BBF7D0', backgroundColor: '#F0FDF4' },
  slotBooked: { borderColor: '#FECACA', backgroundColor: '#FEF2F2' },
  slotLabel: { fontSize: 10.5, color: colors.textMuted, textAlign: 'center' },
  slotStatus: { fontSize: 13, fontWeight: '700', color: '#16A34A', marginTop: 2 },
  slotStatusBooked: { color: '#DC2626' },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.primary, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 7 },
  addText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  shift: { backgroundColor: colors.bgMuted, borderRadius: 12, padding: 12, marginTop: 8, borderLeftWidth: 4 },
  shiftTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shiftTime: { fontSize: 16, fontWeight: '700', color: colors.text },
  shiftPlace: { flex: 1, fontSize: 13.5, color: colors.textMuted },
  pill: { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3 },
  pillText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  shiftLine: { fontSize: 14, color: colors.text, marginTop: 3 },
  shiftNote: { fontSize: 13.5, color: colors.textMuted, marginTop: 3, fontStyle: 'italic' },
  warn: { fontSize: 13, color: '#B45309', marginTop: 3 },
  by: { fontSize: 12, color: colors.textLight, marginTop: 4 },
  formHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, backgroundColor: colors.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  formTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  formBtn: { fontSize: 16, color: colors.primary },
  fLabel: { fontSize: 13, color: colors.textMuted, fontWeight: '600', marginTop: 14, marginBottom: 6 },
  fHint: { fontSize: 12, color: colors.textLight, marginTop: 4 },
  fInput: { backgroundColor: colors.bg, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16, color: colors.text, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.bg, borderRadius: 10, padding: 10 },
  fDate: { fontSize: 16, color: colors.text, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, paddingHorizontal: 14, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 14, color: colors.text },
  chipTextOn: { color: '#fff', fontWeight: '700' },
  cancelBtn: { marginTop: 28, alignItems: 'center', padding: 12 },
  cancelText: { color: colors.danger, fontSize: 16 },
});
