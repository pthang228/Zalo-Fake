import React, { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useApp } from '../state/AppContext';
import { ApiClient } from '../api/client';
import { Ionicons } from '@expo/vector-icons';
import { cardShadow, colors } from '../theme';
import { DEFAULT_BACKEND_URL } from '../appConfig';

// Dang nhap: nhan vien / admin bang ten + mat khau; chu he thong bang ma quan tri (API_TOKEN).
export function SetupScreen({ navigation }: any) {
  const { configure, loginWithPassword, settings, needsLogin } = useApp();
  const [mode, setMode] = useState<'user' | 'token'>('user');
  // Ban web chay tren may tinh (Expo web): mac dinh tro vao backend demo cung may
  const webDefault = Platform.OS === 'web' && typeof window !== 'undefined' ? `http://${window.location.hostname}:8090` : null;
  const [baseUrl, setBaseUrl] = useState(webDefault || settings?.baseUrl || DEFAULT_BACKEND_URL);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

  const checkServer = async (url: string) => {
    try { await new ApiClient(url, '').health(); return true; } catch (e: any) {
      Alert.alert('Không kết nối được máy chủ', `Lỗi: ${e.message}\n\n• Kiểm tra địa chỉ: ${url}\n• Máy chủ (điện thoại Android) có đang chạy không?\n• Ở nhà thì dùng địa chỉ Wi‑Fi, ở ngoài dùng địa chỉ https://…trycloudflare.com`);
      return false;
    }
  };

  const onSubmit = async () => {
    const url = baseUrl.trim().replace(/\/$/, '');
    if (!url) return Alert.alert('Thiếu địa chỉ', 'Nhập địa chỉ máy chủ');
    setBusy(true);
    try {
      if (!(await checkServer(url))) return;
      if (mode === 'user') {
        if (!username.trim() || !password) return Alert.alert('Thiếu thông tin', 'Nhập tên đăng nhập và mật khẩu');
        await loginWithPassword(url, username, password);
      } else {
        const tk = token.trim();
        try { await new ApiClient(url, tk).me(); } catch (e: any) {
          return Alert.alert('Sai mã quản trị', /unauthorized|401/i.test(e.message) ? 'Mã không đúng. Đây là API_TOKEN trong file backend/.env.' : e.message);
        }
        await configure({ ...(settings || { baseUrl: url, token: tk }), baseUrl: url, token: tk });
      }
      if (navigation?.canGoBack?.()) navigation.goBack();
    } catch (e: any) {
      Alert.alert('Không đăng nhập được', e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <View style={styles.logoCircle}><Ionicons name="chatbubbles" size={38} color={colors.primary} /></View>
          <Text style={styles.logoText}>ZaloFake</Text>
          <Text style={styles.subtitle}>{needsLogin ? 'Đăng nhập để tiếp tục' : 'Đổi tài khoản / máy chủ'}</Text>
        </View>
        <View style={styles.card}>

        <View style={styles.seg}>
          {([['user', 'Nhân viên / Admin'], ['token', 'Mã quản trị']] as const).map(([k, label]) => (
            <TouchableOpacity key={k} style={[styles.segBtn, mode === k && styles.segOn]} onPress={() => setMode(k)}>
              <Text style={[styles.segText, mode === k && styles.segTextOn]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Địa chỉ máy chủ</Text>
        <TextInput style={styles.input} value={baseUrl} onChangeText={setBaseUrl} placeholder="http://192.168.1.85:8080"
          autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <Text style={styles.hint}>Ở nhà: địa chỉ Wi‑Fi của máy chủ. Ở ngoài: https://…trycloudflare.com. App tự đổi khi đổi mạng.</Text>

        {mode === 'user' ? (
          <>
            <Text style={styles.label}>Tên đăng nhập</Text>
            <TextInput style={styles.input} value={username} onChangeText={setUsername} placeholder="vd. lan" autoCapitalize="none" autoCorrect={false} textContentType="username" />
            <Text style={styles.label}>Mật khẩu</Text>
            <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder="Mật khẩu admin cấp" autoCapitalize="none"
              autoCorrect={false} secureTextEntry={!show} textContentType="password" onSubmitEditing={onSubmit} />
          </>
        ) : (
          <>
            <Text style={styles.label}>Mã quản trị (API_TOKEN)</Text>
            <TextInput style={styles.input} value={token} onChangeText={setToken} placeholder="Chỉ chủ hệ thống" autoCapitalize="none" autoCorrect={false} secureTextEntry={!show} />
          </>
        )}
        <TouchableOpacity onPress={() => setShow((s) => !s)}><Text style={styles.toggle}>{show ? 'Ẩn' : 'Hiện'} {mode === 'user' ? 'mật khẩu' : 'mã'}</Text></TouchableOpacity>

        <TouchableOpacity style={[styles.button, busy && styles.buttonDisabled]} onPress={onSubmit} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Đăng nhập</Text>}
        </TouchableOpacity>
        </View>
        {mode === 'user' ? <Text style={styles.foot}>Chưa có tài khoản? Nhờ admin công ty tạo cho bạn.</Text> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bgMuted },
  container: { paddingBottom: 40, flexGrow: 1 },
  hero: { backgroundColor: colors.primary, alignItems: 'center', paddingTop: 70, paddingBottom: 70, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  logoCircle: { width: 76, height: 76, borderRadius: 24, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  logoText: { fontSize: 30, fontWeight: '800', color: '#fff' },
  subtitle: { textAlign: 'center', color: 'rgba(255,255,255,0.85)', marginTop: 4, fontSize: 15 },
  card: { backgroundColor: colors.bg, marginHorizontal: 16, marginTop: -44, borderRadius: 20, padding: 18, ...cardShadow, shadowOpacity: 0.1 },
  seg: { flexDirection: 'row', backgroundColor: colors.bgMuted, borderRadius: 10, padding: 3 },
  segBtn: { flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: 8 },
  segOn: { backgroundColor: colors.bg, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segText: { fontSize: 14, color: colors.textMuted, fontWeight: '500' },
  segTextOn: { color: colors.text, fontWeight: '700' },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: 6, marginTop: 16 },
  toggle: { color: colors.primary, fontSize: 13, fontWeight: '600', marginTop: 8, textAlign: 'right' },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, backgroundColor: colors.bgMuted, color: colors.text },
  hint: { fontSize: 12, color: colors.textMuted, marginTop: 6 },
  button: { backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 15, alignItems: 'center', marginTop: 22 },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  foot: { textAlign: 'center', color: colors.textMuted, fontSize: 13, marginTop: 16 },
});
