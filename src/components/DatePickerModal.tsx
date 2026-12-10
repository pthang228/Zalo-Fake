// Lich chon ngay (thuan React Native, chay ca iOS / Android / web).
// Cham ngay de chon; mui ten doi thang; cham tieu de thang de nhay nam.
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const todayIso = () => { const t = new Date(); return iso(t.getFullYear(), t.getMonth(), t.getDate()); };
const HEAD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export default function DatePickerModal({ visible, value, onPick, onClose }: {
  visible: boolean; value: string; onPick: (date: string) => void; onClose: () => void;
}) {
  const [y0, m0] = value.split('-').map(Number);
  const [ym, setYm] = useState({ y: y0, m: m0 - 1 });
  const [yearMode, setYearMode] = useState(false);
  useEffect(() => { if (visible) { setYm({ y: y0, m: m0 - 1 }); setYearMode(false); } }, [visible, value]);

  const cells = useMemo(() => {
    const first = new Date(ym.y, ym.m, 1);
    const lead = (first.getDay() + 6) % 7; // thu 2 dau tuan
    const days = new Date(ym.y, ym.m + 1, 0).getDate();
    const out: (number | null)[] = Array(lead).fill(null);
    for (let d = 1; d <= days; d++) out.push(d);
    while (out.length % 7) out.push(null);
    return out;
  }, [ym]);

  const shift = (n: number) => setYm(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const today = todayIso();
  const pick = (d: string) => { onPick(d); onClose(); };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose}>
        <Pressable style={s.card} onPress={() => {}}>
          <View style={s.head}>
            <TouchableOpacity onPress={() => (yearMode ? setYm((v) => ({ ...v, y: v.y - 12 })) : shift(-1))} hitSlop={10}>
              <Ionicons name="chevron-back" size={22} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setYearMode((v) => !v)} style={s.titleBtn}>
              <Text style={s.title}>{yearMode ? 'Chọn năm' : `Tháng ${ym.m + 1}, ${ym.y}`}</Text>
              <Ionicons name={yearMode ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => (yearMode ? setYm((v) => ({ ...v, y: v.y + 12 })) : shift(1))} hitSlop={10}>
              <Ionicons name="chevron-forward" size={22} color={colors.primary} />
            </TouchableOpacity>
          </View>

          {yearMode ? (
            <View style={s.grid}>
              {Array.from({ length: 12 }, (_, i) => ym.y - 4 + i).map((y) => (
                <TouchableOpacity key={y} style={s.yearCell} onPress={() => { setYm((v) => ({ ...v, y })); setYearMode(false); }}>
                  <Text style={[s.yearText, y === y0 && { backgroundColor: colors.primary, color: '#fff', fontWeight: '700' }]}>{y}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : (
            <>
              <View style={s.row}>{HEAD.map((h) => <Text key={h} style={[s.wd, h === 'CN' && { color: '#E5484D' }]}>{h}</Text>)}</View>
              <View style={s.grid}>
                {cells.map((d, i) => {
                  if (!d) return <View key={i} style={s.cell} />;
                  const v = iso(ym.y, ym.m, d);
                  const sel = v === value, isToday = v === today;
                  return (
                    <TouchableOpacity key={i} style={s.cell} onPress={() => pick(v)}>
                      <View style={[s.dot, sel && s.sel, !sel && isToday && s.today]}>
                        <Text style={[s.dayText, sel && s.selText, !sel && isToday && { color: colors.primary, fontWeight: '700' }]}>{d}</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}

          <View style={s.foot}>
            <TouchableOpacity onPress={() => pick(today)}><Text style={s.footBtn}>Hôm nay</Text></TouchableOpacity>
            <TouchableOpacity onPress={onClose}><Text style={[s.footBtn, { color: colors.textMuted ?? '#888' }]}>Đóng</Text></TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 380, backgroundColor: '#fff', borderRadius: 18, padding: 16 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  titleBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4 },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  row: { flexDirection: 'row' },
  wd: { width: `${100 / 7}%`, textAlign: 'center', fontSize: 12, color: '#888', fontWeight: '600', paddingVertical: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  sel: { backgroundColor: colors.primary },
  today: { borderWidth: 1.5, borderColor: colors.primary },
  dayText: { fontSize: 15, color: colors.text },
  selText: { color: '#fff', fontWeight: '700' },
  yearCell: { width: '25%', paddingVertical: 14, alignItems: 'center' },
  yearText: { fontSize: 16, color: colors.text, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
  foot: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingHorizontal: 4 },
  footBtn: { fontSize: 15, fontWeight: '600', color: colors.primary, padding: 6 },
});
