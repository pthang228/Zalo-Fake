import React, { useCallback, useLayoutEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../state/AppContext';
import { colors } from '../theme';
import { AdminUser, AuditEntry, Company } from '../types';

type Tab = 'users' | 'zalo' | 'audit' | 'company';
const ROLE: Record<string, string> = { owner: 'Chủ hệ thống', admin: 'Admin', staff: 'Nhân viên' };
const ACTION: Record<string, string> = {
  login: 'Đăng nhập', send_text: 'Gửi tin', send_media: 'Gửi ảnh/video', send_sticker: 'Gửi sticker', send_voice: 'Gửi ghi âm', forward: 'Chuyển tiếp',
  undo: 'Thu hồi tin', send_shortcut: 'Gửi phím tắt', calendar_set: 'Sửa lịch phòng', calendar_sheet_change: 'Sheets đổi lịch', calendar_link: 'Gắn file lịch',
  irregular_create: 'Thêm ca bất quy tắc', irregular_update: 'Sửa ca bất quy tắc', irregular_cancel: 'Huỷ ca bất quy tắc', irregular_delete: 'Xoá ca bất quy tắc',
  user_create: 'Tạo tài khoản', user_update: 'Sửa tài khoản', password_change: 'Đổi mật khẩu', zalo_add: 'Thêm Zalo', zalo_remove: 'Xoá Zalo', zalo_logout: 'Đăng xuất Zalo',
  zalo_move: 'Chuyển Zalo sang công ty', company_create: 'Tạo công ty', company_rename: 'Đổi tên công ty', google_service_account: 'Cài tài khoản Google',
};
const fmt = (ts?: number | null) => (ts ? new Date(ts).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '—');

// Quan ly: nhan vien, Zalo + file lich, nhat ky, cong ty (chu he thong)
export function AdminScreen({ navigation }: any) {
  const { api, me, accounts } = useApp();
  const [tab, setTab] = useState<Tab>('users');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [calStatus, setCalStatus] = useState<Record<string, { link: string | null; last_error: string | null; last_sync: number | null }>>({});
  const [sa, setSa] = useState<{ configured: boolean; email: string | null } | null>(null);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const isOwner = me?.role === 'owner';
  const accName = (id: string | null) => accounts.find((a) => a.id === id)?.display_name || id || '';

  useLayoutEffect(() => { navigation.setOptions({ title: me?.company?.name ? `Quản lý · ${me.company.name}` : 'Quản lý' }); }, [navigation, me]);

  const load = useCallback(async () => {
    if (!api) return;
    setBusy(true);
    try {
      if (tab === 'users') setUsers(await api.listUsers());
      if (tab === 'audit') setAudit(await api.audit({ limit: 200 }));
      if (tab === 'company') setCompanies(await api.listCompanies());
      if (tab === 'zalo') {
        setSa(await api.googleServiceAccount());
        const today = new Date().toISOString().slice(0, 10);
        const cal = await api.calendar(today, today);
        setCalStatus(Object.fromEntries(cal.accounts.map((a) => [a.id, a.calendar])));
        setLinks(Object.fromEntries(cal.accounts.map((a) => [a.id, a.calendar.link || ''])));
      }
    } catch (e: any) { Alert.alert('Lỗi', e.message); } finally { setBusy(false); }
  }, [api, tab]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const saveLink = async (accountId: string) => {
    if (!api) return;
    setBusy(true);
    try {
      const r = await api.setCalendarLink(accountId, links[accountId]?.trim() || null);
      if (r.sync && !r.sync.ok) Alert.alert('Đã lưu link, nhưng chưa đọc được', r.sync.reason || '');
      else Alert.alert('Đã gắn file lịch', 'App sẽ đồng bộ với file này mỗi phút.');
      await load();
    } catch (e: any) { Alert.alert('Không lưu được', e.message); } finally { setBusy(false); }
  };

  const createCompany = () => Alert.prompt('Công ty mới', 'Tên công ty', async (name) => {
    if (!name?.trim() || !api) return;
    try { await api.createCompany(name.trim()); load(); } catch (e: any) { Alert.alert('Lỗi', e.message); }
  });
  const renameCompany = (c: Company) => Alert.prompt('Đổi tên công ty', undefined, async (name) => {
    if (!name?.trim() || !api) return;
    try { await api.renameCompany(c.id, name.trim()); load(); } catch (e: any) { Alert.alert('Lỗi', e.message); }
  }, 'plain-text', c.name);
  const moveZalo = (accountId: string) => Alert.alert('Chuyển Zalo sang công ty', accName(accountId), [
    { text: 'Huỷ', style: 'cancel' },
    ...companies.map((c) => ({ text: c.name, onPress: async () => { try { await api!.moveAccountToCompany(accountId, c.id); load(); } catch (e: any) { Alert.alert('Lỗi', e.message); } } })),
  ]);

  return (
    <View style={styles.root}>
      <View style={styles.seg}>
        {([['users', 'Nhân viên'], ['zalo', 'Zalo & lịch'], ['audit', 'Nhật ký'], ...(isOwner ? [['company', 'Công ty']] : [])] as [Tab, string][]).map(([k, l]) => (
          <TouchableOpacity key={k} style={[styles.segBtn, tab === k && styles.segOn]} onPress={() => setTab(k)}>
            <Text style={[styles.segText, tab === k && styles.segTextOn]}>{l}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {busy ? <ActivityIndicator style={{ marginTop: 10 }} color={colors.primary} /> : null}

      <ScrollView contentContainerStyle={{ paddingBottom: 60 }}>
        {tab === 'users' ? (
          <>
            <TouchableOpacity style={styles.newBtn} onPress={() => navigation.navigate('UserEdit', {})}>
              <Ionicons name="person-add-outline" size={20} color={colors.primary} /><Text style={styles.newText}>Tạo tài khoản nhân viên</Text>
            </TouchableOpacity>
            <View style={styles.group}>
              {users.map((u) => (
                <TouchableOpacity key={u.id} style={styles.row} onPress={() => navigation.navigate('UserEdit', { user: u })}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.name, !u.active && { color: colors.textLight, textDecorationLine: 'line-through' }]}>{u.display_name || u.username}</Text>
                    <Text style={styles.sub}>@{u.username} · {ROLE[u.role]}{u.role === 'staff' ? ` · ${u.zalo.map((z) => `${accName(z.account_id)}${z.can_send ? '' : ' (xem)'}`).join(', ') || 'chưa giao Zalo'}` : ''}</Text>
                  </View>
                  {!u.active ? <Text style={styles.locked}>Đã khoá</Text> : null}
                  <Ionicons name="chevron-forward" size={18} color={colors.textLight} />
                </TouchableOpacity>
              ))}
              {!users.length && !busy ? <Text style={styles.empty}>Chưa có tài khoản nào.</Text> : null}
            </View>
          </>
        ) : null}

        {tab === 'zalo' ? (
          <>
            <View style={styles.saBox}>
              <Text style={styles.saTitle}>Tài khoản Google để đồng bộ lịch</Text>
              {sa?.configured ? (
                <Text style={styles.saText}>Chia sẻ mỗi file lịch cho email này với quyền <Text style={{ fontWeight: '700' }}>Người chỉnh sửa</Text>:{'\n'}<Text selectable style={styles.saEmail}>{sa.email}</Text></Text>
              ) : (
                <Text style={styles.saText}>Chưa cài. Chủ hệ thống cần cài file JSON "tài khoản dịch vụ" Google (xem hướng dẫn HUONG-DAN-LICH-PHONG.md).</Text>
              )}
            </View>
            {accounts.map((a) => {
              const st = calStatus[a.id];
              return (
                <View key={a.id} style={styles.zaloCard}>
                  <View style={styles.zaloHead}>
                    <Text style={styles.name}>{a.display_name || a.id}</Text>
                    {isOwner ? <TouchableOpacity onPress={() => { if (!companies.length && api) api.listCompanies().then(setCompanies).then(() => moveZalo(a.id)); else moveZalo(a.id); }}><Text style={styles.link}>Đổi công ty</Text></TouchableOpacity> : null}
                  </View>
                  <Text style={styles.sub}>Link file "Check lịch" (Google Sheets)</Text>
                  <TextInput style={styles.input} value={links[a.id] ?? ''} onChangeText={(t) => setLinks((o) => ({ ...o, [a.id]: t }))}
                    placeholder="https://docs.google.com/spreadsheets/d/…" autoCapitalize="none" autoCorrect={false} />
                  <View style={styles.zaloFoot}>
                    <Text style={[styles.sub, { flex: 1 }, st?.last_error ? { color: colors.danger } : null]} numberOfLines={2}>
                      {!st?.link ? 'Chưa gắn' : st.last_error ? `⚠ ${st.last_error}` : `Đồng bộ lúc ${fmt(st.last_sync)}`}
                    </Text>
                    <TouchableOpacity style={styles.smallBtn} onPress={() => saveLink(a.id)}><Text style={styles.smallBtnText}>Lưu</Text></TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </>
        ) : null}

        {tab === 'audit' ? (
          <View style={styles.group}>
            {audit.map((e) => (
              <View key={e.id} style={styles.logRow}>
                <Text style={styles.logTime}>{fmt(e.ts)}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.logMain}><Text style={{ fontWeight: '700' }}>{e.user_name || 'Hệ thống'}</Text> · {ACTION[e.action] || e.action}</Text>
                  {e.target || e.account_id ? <Text style={styles.sub} numberOfLines={2}>{[e.account_id ? accName(e.account_id) : null, e.target].filter(Boolean).join(' · ')}</Text> : null}
                </View>
              </View>
            ))}
            {!audit.length && !busy ? <Text style={styles.empty}>Chưa có hoạt động.</Text> : null}
          </View>
        ) : null}

        {tab === 'company' ? (
          <>
            <TouchableOpacity style={styles.newBtn} onPress={createCompany}>
              <Ionicons name="business-outline" size={20} color={colors.primary} /><Text style={styles.newText}>Tạo công ty</Text>
            </TouchableOpacity>
            <View style={styles.group}>
              {companies.map((c) => (
                <TouchableOpacity key={c.id} style={styles.row} onPress={() => renameCompany(c)}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{c.name}</Text>
                    <Text style={styles.sub}>{c.accounts.map((a) => a.display_name || a.id).join(', ') || 'Chưa có Zalo'} · {c.users} tài khoản</Text>
                  </View>
                  <Ionicons name="create-outline" size={18} color={colors.textLight} />
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.hint}>Tạo admin cho công ty mới: tab Nhân viên → Tạo tài khoản → chọn công ty, vai trò Admin.</Text>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

// Tao / sua 1 tai khoan: ten, vai tro, Zalo duoc giao (gui hay chi xem), xem Tong ket, khoa, dat lai mat khau
export function UserEditScreen({ route, navigation }: any) {
  const { api, accounts, me } = useApp();
  const u: AdminUser | undefined = route.params?.user;
  const [username, setUsername] = useState(u?.username || '');
  const [name, setName] = useState(u?.display_name || '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'admin' | 'staff'>(u?.role === 'admin' ? 'admin' : 'staff');
  const [canReport, setCanReport] = useState(!!u?.can_report);
  const [active, setActive] = useState(u ? u.active : true);
  const [companyId, setCompanyId] = useState<string | undefined>(u?.company_id || me?.company?.id);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [zalo, setZalo] = useState<Record<string, 'send' | 'view' | undefined>>(
    Object.fromEntries((u?.zalo || []).map((z) => [z.account_id, z.can_send ? 'send' : 'view'])),
  );
  const [busy, setBusy] = useState(false);
  const isOwner = me?.role === 'owner';

  useLayoutEffect(() => { navigation.setOptions({ title: u ? (u.display_name || u.username) : 'Tài khoản mới' }); }, [navigation, u]);
  useFocusEffect(useCallback(() => { if (isOwner && api) api.listCompanies().then(setCompanies).catch(() => {}); }, [api, isOwner]));

  // Zalo chon duoc: Zalo cua cong ty nguoi nay
  const companyAccounts = isOwner && companies.length ? (companies.find((c) => c.id === companyId)?.accounts || []).map((a) => ({ id: a.id, name: a.display_name }))
    : accounts.map((a) => ({ id: a.id, name: a.display_name }));
  const cycle = (id: string) => setZalo((o) => ({ ...o, [id]: o[id] === undefined ? 'send' : o[id] === 'send' ? 'view' : undefined }));

  const save = async () => {
    if (!api) return;
    const zl = Object.entries(zalo).filter(([, v]) => v).map(([account_id, v]) => ({ account_id, can_send: v === 'send' }));
    setBusy(true);
    try {
      if (u) {
        await api.updateUser(u.id, { display_name: name, role, can_report: canReport, active, zalo: zl, ...(password ? { password } : {}) });
      } else {
        if (!username.trim() || password.length < 8) { setBusy(false); return Alert.alert('Thiếu thông tin', 'Tên đăng nhập và mật khẩu (tối thiểu 8 ký tự)'); }
        await api.createUser({ username: username.trim(), password, display_name: name || username, role, can_report: canReport, company_id: companyId, zalo: zl });
        Alert.alert('Đã tạo tài khoản', `Gửi cho nhân viên:\n• Tên đăng nhập: ${username.trim().toLowerCase()}\n• Mật khẩu: (mật khẩu bạn vừa đặt)\n\nNhân viên đổi được mật khẩu trong app (Cá nhân → Đổi mật khẩu).`);
      }
      navigation.goBack();
    } catch (e: any) { Alert.alert('Không lưu được', e.message); } finally { setBusy(false); }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ padding: 14, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <Text style={styles.fLabel}>Tên đăng nhập</Text>
      <TextInput style={[styles.input, u && { color: colors.textMuted }]} value={username} onChangeText={setUsername} editable={!u} autoCapitalize="none" autoCorrect={false} placeholder="vd. lan (chữ thường, số, . _ -)" />
      <Text style={styles.fLabel}>Tên hiển thị</Text>
      <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="vd. Lan" />
      <Text style={styles.fLabel}>{u ? 'Đặt lại mật khẩu (bỏ trống = giữ nguyên)' : 'Mật khẩu (tối thiểu 8 ký tự)'}</Text>
      <TextInput style={styles.input} value={password} onChangeText={setPassword} autoCapitalize="none" autoCorrect={false} secureTextEntry placeholder="••••••••" />

      {isOwner && !u && companies.length ? (
        <>
          <Text style={styles.fLabel}>Công ty</Text>
          <View style={styles.chips}>
            {companies.map((c) => (
              <TouchableOpacity key={c.id} style={[styles.chip, companyId === c.id && styles.chipOn]} onPress={() => { setCompanyId(c.id); setZalo({}); }}>
                <Text style={[styles.chipText, companyId === c.id && styles.chipTextOn]}>{c.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : null}

      <Text style={styles.fLabel}>Vai trò</Text>
      <View style={styles.chips}>
        {(['staff', 'admin'] as const).map((r) => (
          <TouchableOpacity key={r} style={[styles.chip, role === r && styles.chipOn]} onPress={() => setRole(r)}>
            <Text style={[styles.chipText, role === r && styles.chipTextOn]}>{ROLE[r]}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={styles.hint}>{role === 'admin' ? 'Admin quản lý mọi Zalo, lịch, nhân viên của công ty.' : 'Nhân viên chỉ dùng các Zalo được giao bên dưới. Ca bất quy tắc thì thấy chung cả công ty.'}</Text>

      {role === 'staff' ? (
        <>
          <Text style={styles.fLabel}>Zalo được giao (chạm để đổi: Gửi & xem → Chỉ xem → Không)</Text>
          <View style={styles.group}>
            {companyAccounts.map((a) => (
              <TouchableOpacity key={a.id} style={styles.row} onPress={() => cycle(a.id)}>
                <Text style={[styles.name, { flex: 1 }]}>{a.name || a.id}</Text>
                <Text style={[styles.zState, zalo[a.id] === 'send' ? { color: colors.primary } : zalo[a.id] === 'view' ? { color: '#B45309' } : { color: colors.textLight }]}>
                  {zalo[a.id] === 'send' ? 'Gửi & xem' : zalo[a.id] === 'view' ? 'Chỉ xem' : 'Không'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.name}>Xem Tổng kết & tiền</Text>
            <Switch value={canReport} onValueChange={setCanReport} />
          </View>
        </>
      ) : null}

      {u ? (
        <View style={styles.switchRow}>
          <Text style={styles.name}>Cho phép đăng nhập</Text>
          <Switch value={active} onValueChange={setActive} disabled={u.id === me?.id} />
        </View>
      ) : null}
      {u && !active ? <Text style={styles.hint}>Khoá: nhân viên bị đăng xuất khỏi mọi máy ngay.</Text> : null}

      <TouchableOpacity style={[styles.saveBtn, busy && { opacity: 0.6 }]} onPress={save} disabled={busy}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{u ? 'Lưu thay đổi' : 'Tạo tài khoản'}</Text>}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgMuted },
  seg: { flexDirection: 'row', backgroundColor: colors.bg, padding: 6, gap: 4 },
  segBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  segOn: { backgroundColor: '#EAF2FF' },
  segText: { fontSize: 13.5, color: colors.textMuted, fontWeight: '500' },
  segTextOn: { color: colors.primary, fontWeight: '700' },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.bg, margin: 12, marginBottom: 0, padding: 13, borderRadius: 12 },
  newText: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  group: { backgroundColor: colors.bg, marginHorizontal: 12, marginTop: 10, borderRadius: 12, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
  name: { fontSize: 16, color: colors.text },
  sub: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  locked: { fontSize: 12, color: colors.danger, fontWeight: '600' },
  empty: { padding: 16, color: colors.textMuted, textAlign: 'center' },
  hint: { fontSize: 12.5, color: colors.textMuted, marginHorizontal: 4, marginTop: 6, lineHeight: 18 },
  saBox: { backgroundColor: '#EAF2FF', margin: 12, marginBottom: 0, borderRadius: 12, padding: 12 },
  saTitle: { fontSize: 14, fontWeight: '700', color: colors.text, marginBottom: 4 },
  saText: { fontSize: 13.5, color: colors.text, lineHeight: 19 },
  saEmail: { color: colors.primary, fontWeight: '600' },
  zaloCard: { backgroundColor: colors.bg, marginHorizontal: 12, marginTop: 10, borderRadius: 12, padding: 12 },
  zaloHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  zaloFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  link: { color: colors.primary, fontSize: 13.5 },
  input: { backgroundColor: colors.bgMuted, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15, color: colors.text, marginTop: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  smallBtn: { backgroundColor: colors.primary, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 7 },
  smallBtnText: { color: '#fff', fontWeight: '700' },
  logRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
  logTime: { width: 86, fontSize: 12, color: colors.textLight, marginTop: 2 },
  logMain: { fontSize: 14, color: colors.text },
  fLabel: { fontSize: 13, color: colors.textMuted, fontWeight: '600', marginTop: 16, marginBottom: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  chip: { borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, paddingHorizontal: 14, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 14, color: colors.text },
  chipTextOn: { color: '#fff', fontWeight: '700' },
  zState: { fontSize: 14, fontWeight: '600' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.bg, borderRadius: 12, padding: 14, marginTop: 12 },
  saveBtn: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 15, alignItems: 'center', marginTop: 24 },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
