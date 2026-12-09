import React, { useState, useCallback, useEffect, useRef } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../state/AppContext';
import { Avatar } from '../components/Avatar';
import { colors } from '../theme';
import { Account, PhoneSyncStatus } from '../types';

const syncRunning = (s?: PhoneSyncStatus | null) => !!s && !['idle', 'done', 'error', 'cancelled'].includes(s.state);

// Tien trinh dong bo tu dien thoai (backend tra thong bao khong dau -> doi sang cau de doc)
function syncStepText(s: PhoneSyncStatus): string {
  switch (s.state) {
    case 'starting': return 'Đang chuẩn bị (tạm ngắt kết nối tài khoản)...';
    case 'requesting': return 'Đang gửi yêu cầu tới điện thoại...';
    case 'waiting_phone': return /da dong y/i.test(s.message)
      ? 'Điện thoại đã đồng ý, đang gửi dữ liệu (có thể vài phút)...'
      : 'Mở Zalo trên điện thoại và bấm "ĐỒNG BỘ NGAY".';
    case 'downloading': return 'Đang tải bản sao lưu từ điện thoại...';
    case 'importing': return 'Đang giải nén và nạp tin nhắn...';
    case 'finishing': return 'Đang kết nối lại tài khoản...';
    default: return s.message;
  }
}

function Row({ icon, color, label, value, onPress, last }: { icon: any; color?: string; label: string; value?: string; onPress?: () => void; last?: boolean }) {
  return (
    <TouchableOpacity style={[styles.row, last && { borderBottomWidth: 0 }]} onPress={onPress} disabled={!onPress}>
      <Ionicons name={icon} size={22} color={color || colors.primary} style={styles.rowIcon} />
      <Text style={styles.rowLabel}>{label}</Text>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      {onPress ? <Ionicons name="chevron-forward" size={18} color={colors.textLight} /> : null}
    </TouchableOpacity>
  );
}

export function ProfileScreen({ navigation }: any) {
  const { accounts, activeAccount, activeAccountId, setActiveAccount, api, wsConnected, refreshAccounts, me, isAdmin, logout } = useApp();
  const ROLE: Record<string, string> = { owner: 'Chủ hệ thống', admin: 'Admin', staff: 'Nhân viên' };

  const onChangePassword = () => {
    Alert.prompt('Đổi mật khẩu', 'Mật khẩu hiện tại', (oldPw) => {
      if (!oldPw) return;
      Alert.prompt('Mật khẩu mới', 'Tối thiểu 8 ký tự. Đổi xong phải đăng nhập lại.', async (newPw) => {
        if (!newPw || !api) return;
        try { await api.changePassword(oldPw, newPw); Alert.alert('Đã đổi mật khẩu', 'Đăng nhập lại bằng mật khẩu mới.'); logout(); } catch (e: any) { Alert.alert('Không đổi được', e.message); }
      }, 'secure-text');
    }, 'secure-text');
  };
  const onLogout = () => Alert.alert('Đăng xuất?', undefined, [{ text: 'Huỷ', style: 'cancel' }, { text: 'Đăng xuất', style: 'destructive', onPress: () => logout() }]);
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [reconnecting, setReconnecting] = useState<string | null>(null);

  const onReconnect = useCallback(async (acc: Account) => {
    if (!api) return;
    if (!isAdmin) { Alert.alert(acc.display_name || acc.id, 'Zalo này đang mất kết nối. Báo admin đăng nhập lại.'); return; }
    setReconnecting(acc.id);
    try {
      await api.reconnectAccount(acc.id);
      await refreshAccounts();
    } catch (e: any) {
      // Phien het han -> dang nhap lai bang QR/Cookie. KHONG xoa du lieu:
      // dang nhap dung tai khoan nay thi tin nhan cu van con nguyen.
      Alert.alert(
        'Cần đăng nhập lại',
        'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại bằng QR/Cookie.\n\n✅ TIN NHẮN CŨ VẪN GIỮ NGUYÊN — chỉ cần đăng nhập đúng tài khoản này, KHÔNG bị mất dữ liệu.',
        [
          { text: 'Để sau', style: 'cancel' },
          { text: 'Đăng nhập QR/Cookie', onPress: () => navigation.navigate('AddAccount') },
        ]
      );
    } finally { setReconnecting(null); }
  }, [api, refreshAccounts, navigation, isAdmin]);

  const onSync = useCallback(async () => {
    if (!api || !activeAccount) return;
    setBusy(true);
    try {
      await api.syncContacts(activeAccount.id);
      await api.fetchHistory(activeAccount.id, 300);
      Alert.alert('Đồng bộ', 'Đang kéo danh bạ + tin nhắn gần đây về.');
    } catch (e: any) { Alert.alert('Lỗi', e.message); } finally { setBusy(false); }
  }, [api, activeAccount]);

  // ---- Dong bo tu dien thoai (Zalo dien thoai gui toan bo lich su + anh sang) ----
  const [phoneSync, setPhoneSync] = useState<PhoneSyncStatus | null>(null);
  const mounted = useRef(true);
  const watching = useRef<string | null>(null);
  useEffect(() => () => { mounted.current = false; }, []);

  // Hoi trang thai moi 2 giay den khi xong; xong thi bao ket qua 1 lan
  const watchSync = useCallback(async (accId: string) => {
    if (!api || watching.current === accId) return;
    watching.current = accId;
    try {
      for (;;) {
        let s: PhoneSyncStatus;
        try { s = await api.phoneSyncStatus(accId); } catch { return; }
        if (!mounted.current) return;
        setPhoneSync(s);
        if (!syncRunning(s)) {
          if (s.state === 'done') {
            const t = s.result?.totals;
            Alert.alert('Đồng bộ xong', t ? `Đã thêm ${t.saved.toLocaleString('vi-VN')} tin mới (bỏ qua ${t.skipped.toLocaleString('vi-VN')} tin đã có).` : s.message);
            refreshAccounts();
          } else if (s.state === 'error') Alert.alert('Đồng bộ lỗi', s.message);
          return;
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
    } finally { if (watching.current === accId) watching.current = null; }
  }, [api, refreshAccounts]);

  // Mo tab khi dang co lan dong bo chay nen -> tiep tuc theo doi
  useEffect(() => {
    setPhoneSync(null);
    if (!api || !activeAccount || !isAdmin) return;
    api.phoneSyncStatus(activeAccount.id)
      .then((s) => { if (mounted.current && syncRunning(s)) { setPhoneSync(s); watchSync(activeAccount.id); } })
      .catch(() => {});
  }, [api, activeAccount?.id, watchSync, isAdmin]);

  const onPhoneSync = useCallback(() => {
    if (!api || !activeAccount) return;
    const accId = activeAccount.id;
    if (syncRunning(phoneSync)) {
      Alert.alert('Đang đồng bộ', 'Huỷ lần đồng bộ này?', [
        { text: 'Không', style: 'cancel' },
        { text: 'Huỷ đồng bộ', style: 'destructive', onPress: () => { api.cancelPhoneSync(accId).catch((e) => Alert.alert('Lỗi', e.message)); } },
      ]);
      return;
    }
    Alert.alert(
      'Đồng bộ từ điện thoại',
      `Zalo trên điện thoại của "${activeAccount.display_name || accId}" sẽ hiện thông báo. Mở Zalo và bấm "ĐỒNG BỘ NGAY" để gửi toàn bộ tin nhắn cũ (kèm ảnh) sang đây.\n\nTài khoản sẽ tạm ngắt vài phút. Tin đã có sẽ không bị trùng.`,
      [
        { text: 'Huỷ', style: 'cancel' },
        {
          text: 'Bắt đầu',
          onPress: async () => {
            try {
              setPhoneSync(await api.startPhoneSync(accId));
              watchSync(accId);
            } catch (e: any) { Alert.alert('Không bắt đầu được', e.message); }
          },
        },
      ],
    );
  }, [api, activeAccount, phoneSync, watchSync]);

  const onRemove = (acc: Account) => {
    if (!isAdmin) return;
    Alert.alert(acc.display_name || acc.id, 'Chọn thao tác', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Đăng xuất', onPress: async () => { await api?.removeAccount(acc.id, false); refreshAccounts(); } },
      { text: 'Xóa hẳn dữ liệu', style: 'destructive', onPress: async () => { await api?.removeAccount(acc.id, true); refreshAccounts(); } },
    ]);
  };

  const roleLabel = me ? ROLE[me.role] : '';
  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
      {/* Nguoi dang dung app */}
      <View style={[styles.hero, { paddingTop: insets.top + 18 }]}>
        <Avatar uri={null} name={me?.display_name || 'Z'} size={64} />
        <View style={styles.profileInfo}>
          <Text style={styles.heroName} numberOfLines={1}>{me?.display_name || 'ZaloFake'}</Text>
          <Text style={styles.heroSub} numberOfLines={1}>{[roleLabel, me?.company?.name].filter(Boolean).join(' · ')}</Text>
        </View>
        <View style={styles.connPill}>
          <View style={[styles.wsDot, { backgroundColor: wsConnected ? colors.online : colors.danger }]} />
          <Text style={styles.connText}>{wsConnected ? 'Trực tuyến' : 'Mất kết nối'}</Text>
        </View>
      </View>

      {/* Zalo dang dung */}
      <Text style={styles.groupTitle}>{isAdmin ? `Zalo của công ty (${accounts.length})` : `Zalo được giao (${accounts.length})`}</Text>
      <View style={styles.group}>
        {accounts.map((acc, i) => (
          <TouchableOpacity key={acc.id} style={[styles.accRow, i > 0 && styles.sepTop]} onPress={() => acc.online ? setActiveAccount(acc.id) : onReconnect(acc)} onLongPress={() => onRemove(acc)}>
            <Avatar uri={acc.avatar} name={acc.display_name || acc.id} size={42} online={acc.online} showPresence />
            <View style={{ flex: 1 }}>
              <Text style={styles.accName} numberOfLines={1}>{acc.display_name || acc.id}</Text>
              <Text style={[styles.accStatus, !acc.online && { color: acc.status === 'error' ? colors.danger : colors.textMuted }]} numberOfLines={1}>
                {acc.online ? (acc.can_send === false ? 'Đang hoạt động · chỉ xem' : 'Đang hoạt động') : acc.status === 'error' ? 'Hết phiên đăng nhập' : 'Ngoại tuyến'}
                {!acc.online && !isAdmin ? ' · báo admin' : ''}
              </Text>
            </View>
            {reconnecting === acc.id ? <ActivityIndicator color={colors.primary} />
              : acc.online ? (acc.id === activeAccountId ? <Ionicons name="checkmark-circle" size={22} color={colors.primary} /> : null)
              : isAdmin ? <TouchableOpacity style={styles.loginBtn} onPress={() => onReconnect(acc)}><Text style={styles.loginBtnText}>Đăng nhập</Text></TouchableOpacity> : null}
          </TouchableOpacity>
        ))}
        {!accounts.length ? <Text style={styles.empty}>{isAdmin ? 'Chưa có Zalo nào.' : 'Chưa được giao Zalo nào. Nhờ admin giao cho bạn.'}</Text> : null}
        {isAdmin ? (
          <TouchableOpacity style={[styles.accRow, styles.sepTop]} onPress={() => navigation.navigate('AddAccount')}>
            <View style={styles.addIcon}><Ionicons name="add" size={24} color={colors.primary} /></View>
            <Text style={[styles.accName, { color: colors.primary }]}>Thêm tài khoản Zalo</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {isAdmin ? (
        <>
          <Text style={styles.groupTitle}>Quản lý</Text>
          <View style={styles.group}>
            <Row icon="people-outline" label="Nhân viên, Zalo & lịch, nhật ký" onPress={() => navigation.navigate('Admin')} />
            <Row icon="flash-outline" label="Phím tắt gửi nhanh" onPress={() => navigation.navigate('Shortcuts')} last />
          </View>

          <Text style={styles.groupTitle}>Dữ liệu</Text>
          <View style={styles.group}>
            <Row icon="sync-outline" label={busy ? 'Đang đồng bộ...' : 'Đồng bộ danh bạ + tin gần đây'} onPress={busy ? undefined : onSync} />
            <Row icon="phone-portrait-outline" label={syncRunning(phoneSync) ? 'Đang đồng bộ từ điện thoại...' : 'Đồng bộ từ điện thoại'}
              onPress={activeAccount?.online ? onPhoneSync : undefined} value={activeAccount && !activeAccount.online ? 'Cần đăng nhập' : undefined} last />
            {syncRunning(phoneSync) ? (
              <View style={styles.syncBox}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.syncText}>{syncStepText(phoneSync!)}</Text>
              </View>
            ) : null}
          </View>
        </>
      ) : null}

      <Text style={styles.groupTitle}>Tài khoản & hệ thống</Text>
      <View style={styles.group}>
        {me && me.id !== 'system' ? <Row icon="key-outline" label="Đổi mật khẩu" onPress={onChangePassword} /> : null}
        <Row icon="server-outline" label="Máy chủ / đăng nhập" value={wsConnected ? 'Đã kết nối' : 'Mất kết nối'} onPress={() => navigation.navigate('Setup')} last />
      </View>

      <TouchableOpacity style={styles.logout} onPress={onLogout}>
        <Ionicons name="log-out-outline" size={20} color={colors.danger} />
        <Text style={styles.logoutText}>Đăng xuất</Text>
      </TouchableOpacity>
      <Text style={styles.note}>ZaloFake · gọi thoại / video chạy qua máy chủ của công ty.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgMuted },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.bg, paddingHorizontal: 16, paddingBottom: 18, borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
  heroName: { fontSize: 20, fontWeight: '700', color: colors.text },
  heroSub: { fontSize: 14, color: colors.textMuted, marginTop: 3 },
  connPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.bgMuted, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  connText: { fontSize: 12, color: colors.textMuted, fontWeight: '600' },
  sepTop: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator },
  empty: { padding: 16, color: colors.textMuted, fontSize: 14 },
  logout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.bg, marginHorizontal: 12, marginTop: 20, borderRadius: 14, paddingVertical: 14 },
  logoutText: { color: colors.danger, fontSize: 16, fontWeight: '600' },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.bg, padding: 16, marginBottom: 8 },
  profileInfo: { flex: 1 },
  profileName: { fontSize: 19, fontWeight: '700', color: colors.text },
  profileSub: { fontSize: 14, color: colors.textMuted, marginTop: 3 },
  wsDot: { width: 10, height: 10, borderRadius: 5 },
  groupTitle: { fontSize: 13, color: colors.textMuted, fontWeight: '600', marginHorizontal: 20, marginTop: 20, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.3 },
  group: { backgroundColor: colors.bg, marginHorizontal: 12, borderRadius: 14, overflow: 'hidden' },
  accRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  accName: { fontSize: 16, color: colors.text },
  accStatus: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  addIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.bgMuted, alignItems: 'center', justifyContent: 'center' },
  loginBtn: { backgroundColor: colors.primary, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 7 },
  loginBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
  rowIcon: { marginRight: 14, width: 24 },
  rowLabel: { flex: 1, fontSize: 16, color: colors.text },
  rowValue: { fontSize: 14, color: colors.textMuted, marginRight: 6 },
  note: { fontSize: 12, color: colors.textLight, margin: 16, lineHeight: 18, textAlign: 'center' },
  syncBox: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.bgMuted },
  syncText: { flex: 1, fontSize: 13, color: colors.primary, lineHeight: 18 },
});
