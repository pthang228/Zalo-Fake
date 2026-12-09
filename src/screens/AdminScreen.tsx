import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useApp } from '../state/AppContext';
import { Avatar } from '../components/Avatar';
import { EmptyState } from '../components/EmptyState';
import { colors } from '../theme';
import { AdminUser, AuditEntry, Company } from '../types';

export type AdminTab = 'users' | 'zalo' | 'audit' | 'company';
const TITLE: Record<AdminTab, string> = { users: 'Nhân viên', zalo: 'Zalo & lịch phòng', audit: 'Nhật ký hoạt động', company: 'Công ty' };
const ROLE: Record<string, string> = { owner: 'Chủ hệ thống', admin: 'Admin', staff: 'Nhân viên' };
const ACTION: Record<string, string> = {
  login: 'Đăng nhập', send_text: 'Gửi tin', send_media: 'Gửi ảnh/video', send_sticker: 'Gửi sticker', send_voice: 'Gửi ghi âm', forward: 'Chuyển tiếp',
  undo: 'Thu hồi tin', send_shortcut: 'Gửi phím tắt', calendar_set: 'Sửa lịch phòng', calendar_sheet_change: 'Sheets đổi lịch', calendar_link: 'Gắn file lịch',
  irregular_create: 'Thêm ca bất quy tắc', irregular_update: 'Sửa ca bất quy tắc', irregular_cancel: 'Huỷ ca bất quy tắc', irregular_delete: 'Xoá ca bất quy tắc',
  user_create: 'Tạo tài khoản', user_update: 'Sửa tài khoản', password_change: 'Đổi mật khẩu', zalo_add: 'Thêm Zalo', zalo_remove: 'Xoá Zalo', zalo_logout: 'Đăng xuất Zalo',
  zalo_move: 'Chuyển Zalo sang công ty', company_create: 'Tạo công ty', company_rename: 'Đổi tên công ty', google_service_account: 'Cài tài khoản Google',
};
// Bieu tuong + mau theo nhom hanh dong (nhat ky de nhin)
function actionIcon(a: string): [any, string] {
  if (a.startsWith('send') || a === 'forward' || a === 'undo') return ['chatbubble-ellipses', colors.primary];
  if (a.startsWith('calendar') || a.startsWith('irregular')) return ['calendar', '#0E9F6E'];
  if (a.startsWith('user') || a === 'password_change' || a === 'login') return ['person', '#7C3AED'];
  if (a.startsWith('zalo')) return ['logo-whatsapp', '#D97706'];
  return ['settings', colors.textMuted];
}
const hhmm = (ts: number) => new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
const fmt = (ts?: number | null) => (ts ? new Date(ts).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '—');
function dayLabel(ts: number) {
  const d = new Date(ts); d.setHours(0, 0, 0, 0);
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((t.getTime() - d.getTime()) / 86400000);
  if (diff === 0) return 'Hôm nay';
  if (diff === 1) return 'Hôm qua';
  return d.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit' });
}

function HeaderAdd({ onPress }: { onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} hitSlop={10} style={{ paddingHorizontal: 8 }}>
      <Ionicons name="add" size={28} color="#fff" />
    </TouchableOpacity>
  );
}

// Quan ly: moi muc (nhan vien / Zalo & lich / nhat ky / cong ty) la 1 man rieng, mo tu tab Ca nhan
export function AdminScreen({ navigation, route }: any) {
  const { api, me, accounts } = useApp();
  const tab: AdminTab = route?.params?.tab || 'users';
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [calStatus, setCalStatus] = useState<Record<string, { link: string | null; last_error: string | null; last_sync: number | null }>>({});
  const [sa, setSa] = useState<{ configured: boolean; email: string | null } | null>(null);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const isOwner = me?.role === 'owner';
  const accName = (id: string | null) => accounts.find((a) => a.id === id)?.display_name || id || '';

  const createCompany = useCallback(() => Alert.prompt('Công ty mới', 'Tên công ty', async (name) => {
    if (!name?.trim() || !api) return;
    try { await api.createCompany(name.trim()); setCompanies(await api.listCompanies()); } catch (e: any) { Alert.alert('Lỗi', e.message); }
  }), [api]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: TITLE[tab],
      headerRight: tab === 'users' ? () => <HeaderAdd onPress={() => navigation.navigate('UserEdit', {})} />
        : tab === 'company' && isOwner ? () => <HeaderAdd onPress={createCompany} /> : undefined,
    });
  }, [navigation, tab, isOwner, createCompany]);

  const load = useCallback(async () => {
    if (!api) return;
    setBusy(true);
    try {
      if (tab === 'users') setUsers(await api.listUsers());
      if (tab === 'audit') setAudit(await api.audit({ limit: 200 }));
      if (tab === 'company' || (tab === 'zalo' && isOwner)) setCompanies(await api.listCompanies());
      if (tab === 'zalo') {
        setSa(await api.googleServiceAccount());
        const today = new Date().toISOString().slice(0, 10);
        const cal = await api.calendar(today, today);
        setCalStatus(Object.fromEntries(cal.accounts.map((a) => [a.id, a.calendar])));
        setLinks(Object.fromEntries(cal.accounts.map((a) => [a.id, a.calendar.link || ''])));
      }
    } catch (e: any) { Alert.alert('Lỗi', e.message); } finally { setBusy(false); setLoaded(true); }
  }, [api, tab, isOwner]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const saveLink = async (accountId: string) => {
    if (!api) return;
    setBusy(true);
    try {
      const r = await api.setCalendarLink(accountId, links[accountId]?.trim() || null);
      if (r.sync && !r.sync.ok) Alert.alert('Đã lưu link, nhưng chưa đọc được', r.sync.reason || '');
      setEditing(null);
      await load();
    } catch (e: any) { Alert.alert('Không lưu được', e.message); } finally { setBusy(false); }
  };
  const renameCompany = (c: Company) => Alert.prompt('Đổi tên công ty', undefined, async (name) => {
    if (!name?.trim() || !api) return;
    try { await api.renameCompany(c.id, name.trim()); load(); } catch (e: any) { Alert.alert('Lỗi', e.message); }
  }, 'plain-text', c.name);
  const moveZalo = (accountId: string) => Alert.alert('Chuyển Zalo sang công ty', accName(accountId), [
    { text: 'Huỷ', style: 'cancel' },
    ...companies.map((c) => ({ text: c.name, onPress: async () => { try { await api!.moveAccountToCompany(accountId, c.id); load(); } catch (e: any) { Alert.alert('Lỗi', e.message); } } })),
  ]);

  // Nhan vien chia nhom: Admin / Nhan vien / Da khoa
  const userGroups = useMemo(() => {
    const g: [string, AdminUser[]][] = [
      ['Admin', users.filter((u) => u.active && u.role !== 'staff')],
      ['Nhân viên', users.filter((u) => u.active && u.role === 'staff')],
      ['Đã khoá', users.filter((u) => !u.active)],
    ];
    return g.filter(([, l]) => l.length);
  }, [users]);

  // Nhat ky chia theo ngay
  const auditDays = useMemo(() => {
    const out: { label: string; items: AuditEntry[] }[] = [];
    for (const e of audit) {
      const label = dayLabel(e.ts);
      if (out[out.length - 1]?.label !== label) out.push({ label, items: [] });
      out[out.length - 1].items.push(e);
    }
    return out;
  }, [audit]);

  const refresh = <RefreshControl refreshing={busy && loaded} onRefresh={load} tintColor={colors.primary} />;
  const firstLoad = busy && !loaded ? <ActivityIndicator style={{ marginTop: 24 }} color={colors.primary} /> : null;

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: 60 }} refreshControl={refresh} keyboardShouldPersistTaps="handled">
      {firstLoad}

      {tab === 'users' ? (
        <>
          {userGroups.map(([title, list]) => (
            <View key={title}>
              <Text style={styles.section}>{title} · {list.length}</Text>
              <View style={styles.group}>
                {list.map((u, i) => (
                  <TouchableOpacity key={u.id} style={[styles.row, i > 0 && styles.sepTop]} onPress={() => navigation.navigate('UserEdit', { user: u })}>
                    <Avatar name={u.display_name || u.username} size={40} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.name, !u.active && styles.dim]} numberOfLines={1}>{u.display_name || u.username}</Text>
                      <Text style={styles.sub} numberOfLines={1}>@{u.username}{u.role === 'owner' ? ' · Chủ hệ thống' : ''}</Text>
                      {u.role === 'staff' ? (
                        <View style={styles.tags}>
                          {u.zalo.length ? u.zalo.map((z) => (
                            <View key={z.account_id} style={[styles.tag, !z.can_send && styles.tagView]}>
                              <Text style={[styles.tagText, !z.can_send && styles.tagViewText]} numberOfLines={1}>{accName(z.account_id)}{z.can_send ? '' : ' · xem'}</Text>
                            </View>
                          )) : <Text style={styles.subWarn}>Chưa giao Zalo</Text>}
                          {u.can_report ? <View style={[styles.tag, styles.tagMoney]}><Text style={[styles.tagText, { color: '#0E9F6E' }]}>Tổng kết</Text></View> : null}
                        </View>
                      ) : null}
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.textLight} />
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ))}
          {loaded && !users.length ? <EmptyState icon="people-outline" title="Chưa có tài khoản nào" sub="Bấm + ở góc trên để tạo tài khoản cho nhân viên." /> : null}
        </>
      ) : null}

      {tab === 'zalo' ? (
        <>
          <TouchableOpacity style={styles.info} disabled={!sa?.email} onPress={async () => { await Clipboard.setStringAsync(sa!.email!); Alert.alert('Đã chép email'); }}>
            <Ionicons name="information-circle" size={20} color={colors.primary} />
            {sa?.configured ? (
              <View style={{ flex: 1 }}>
                <Text style={styles.infoText}>Chia sẻ file lịch (quyền <Text style={{ fontWeight: '700' }}>Người chỉnh sửa</Text>) cho email:</Text>
                <Text style={styles.infoEmail} numberOfLines={1} ellipsizeMode="middle">{sa.email}</Text>
                <Text style={styles.sub}>Chạm để chép email</Text>
              </View>
            ) : <Text style={styles.infoText}>Chưa cài tài khoản Google để đồng bộ lịch (xem HUONG-DAN-LICH-PHONG.md).</Text>}
          </TouchableOpacity>

          <Text style={styles.section}>File lịch của từng Zalo</Text>
          <View style={styles.group}>
            {accounts.map((a, i) => {
              const st = calStatus[a.id];
              const open = editing === a.id;
              const state = !st?.link ? { t: 'Chưa gắn file lịch', c: colors.textMuted, i: 'ellipse-outline' }
                : st.last_error ? { t: st.last_error, c: colors.danger, i: 'alert-circle' }
                : { t: `Đồng bộ ${fmt(st.last_sync)}`, c: '#0E9F6E', i: 'checkmark-circle' };
              return (
                <View key={a.id} style={i > 0 ? styles.sepTop : undefined}>
                  <TouchableOpacity style={styles.row} onPress={() => setEditing(open ? null : a.id)}>
                    <Avatar uri={a.avatar} name={a.display_name || a.id} size={40} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name} numberOfLines={1}>{a.display_name || a.id}</Text>
                      <View style={styles.stateRow}>
                        <Ionicons name={state.i as any} size={14} color={state.c} />
                        <Text style={[styles.sub, { color: state.c, marginTop: 0, flex: 1 }]} numberOfLines={1}>{state.t}</Text>
                      </View>
                    </View>
                    <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textLight} />
                  </TouchableOpacity>
                  {open ? (
                    <View style={styles.editBox}>
                      <Text style={styles.fLabel}>Link Google Sheets "Check lịch"</Text>
                      <TextInput style={styles.input} value={links[a.id] ?? ''} onChangeText={(t) => setLinks((o) => ({ ...o, [a.id]: t }))}
                        placeholder="https://docs.google.com/spreadsheets/d/…" autoCapitalize="none" autoCorrect={false} />
                      <View style={styles.editFoot}>
                        {isOwner ? <TouchableOpacity onPress={() => moveZalo(a.id)}><Text style={styles.link}>Chuyển sang công ty khác</Text></TouchableOpacity> : <View />}
                        <TouchableOpacity style={styles.smallBtn} onPress={() => saveLink(a.id)}><Text style={styles.smallBtnText}>Lưu</Text></TouchableOpacity>
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
          {!accounts.length ? <EmptyState icon="chatbubbles-outline" title="Chưa có Zalo nào" sub="Thêm Zalo ở tab Cá nhân." /> : null}
        </>
      ) : null}

      {tab === 'audit' ? (
        <>
          {auditDays.map((d) => (
            <View key={d.label}>
              <Text style={styles.section}>{d.label}</Text>
              <View style={styles.group}>
                {d.items.map((e, i) => {
                  const [icon, color] = actionIcon(e.action);
                  return (
                    <View key={e.id} style={[styles.logRow, i > 0 && styles.sepTop]}>
                      <View style={[styles.logIcon, { backgroundColor: color + '1A' }]}><Ionicons name={icon} size={16} color={color} /></View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.logMain} numberOfLines={1}>{ACTION[e.action] || e.action}{e.target ? <Text style={styles.logTarget}>  {e.target}</Text> : null}</Text>
                        <Text style={styles.sub} numberOfLines={1}>{[e.user_name || 'Hệ thống', e.account_id ? accName(e.account_id) : null].filter(Boolean).join(' · ')}</Text>
                      </View>
                      <Text style={styles.logTime}>{hhmm(e.ts)}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
          ))}
          {loaded && !audit.length ? <EmptyState icon="time-outline" title="Chưa có hoạt động" sub="Mọi thao tác của admin và nhân viên sẽ hiện ở đây." /> : null}
        </>
      ) : null}

      {tab === 'company' ? (
        <>
          <View style={[styles.group, { marginTop: 14 }]}>
            {companies.map((c, i) => (
              <TouchableOpacity key={c.id} style={[styles.row, i > 0 && styles.sepTop]} onPress={() => renameCompany(c)}>
                <View style={styles.coIcon}><Ionicons name="business" size={20} color={colors.primary} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>{c.name}</Text>
                  <Text style={styles.sub} numberOfLines={2}>{c.accounts.length} Zalo · {c.users} tài khoản{c.accounts.length ? `\n${c.accounts.map((a) => a.display_name || a.id).join(', ')}` : ''}</Text>
                </View>
                <Ionicons name="create-outline" size={18} color={colors.textLight} />
              </TouchableOpacity>
            ))}
          </View>
          {loaded && !companies.length ? <EmptyState icon="business-outline" title="Chưa có công ty" sub="Bấm + để tạo công ty." /> : null}
          <Text style={styles.hint}>Tạo admin cho một công ty: Nhân viên → + → chọn công ty, vai trò Admin.</Text>
        </>
      ) : null}
    </ScrollView>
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
  section: { fontSize: 13, color: colors.textMuted, fontWeight: '600', marginHorizontal: 20, marginTop: 18, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.3 },
  group: { backgroundColor: colors.bg, marginHorizontal: 12, borderRadius: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  sepTop: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator },
  name: { fontSize: 16, color: colors.text, fontWeight: '500' },
  dim: { color: colors.textLight },
  sub: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  subWarn: { fontSize: 12.5, color: '#B45309' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  tag: { backgroundColor: colors.primarySoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, maxWidth: "100%", flexShrink: 1 },
  tagText: { fontSize: 12, color: colors.primary, fontWeight: '600' },
  tagView: { backgroundColor: '#FEF3C7' },
  tagViewText: { color: '#B45309' },
  tagMoney: { backgroundColor: '#DEF7EC' },
  hint: { fontSize: 12.5, color: colors.textMuted, marginHorizontal: 20, marginTop: 10, lineHeight: 18 },
  info: { flexDirection: 'row', gap: 10, backgroundColor: colors.primarySoft, marginHorizontal: 12, marginTop: 14, borderRadius: 14, padding: 12 },
  infoText: { flex: 1, fontSize: 13.5, color: colors.text, lineHeight: 19 },
  infoEmail: { color: colors.primary, fontWeight: "600", fontSize: 13.5, marginTop: 4 },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  editBox: { paddingHorizontal: 14, paddingBottom: 14, backgroundColor: colors.bg },
  editFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  link: { color: colors.primary, fontSize: 13.5 },
  input: { backgroundColor: colors.bgMuted, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15, color: colors.text, marginTop: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  smallBtn: { backgroundColor: colors.primary, borderRadius: 16, paddingHorizontal: 18, paddingVertical: 8 },
  smallBtnText: { color: '#fff', fontWeight: '700' },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  logIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  logTime: { fontSize: 12, color: colors.textLight },
  logMain: { fontSize: 14.5, color: colors.text, fontWeight: '600' },
  logTarget: { fontWeight: '400', color: colors.textMuted },
  coIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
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
