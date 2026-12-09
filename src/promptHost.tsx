// Alert.prompt (hop nhap chu) chi co tren iPhone. Tren ANDROID, thay bang hop nhap rieng de cac nut
// "Doi mat khau", "Tao/doi ten cong ty", "Tao phim tat" van dung duoc. Web: xem webAlert.ts.
// Gan <PromptHost /> 1 lan o goc app; cac cho goi Alert.prompt giu nguyen.
import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { colors } from './theme';

type Btn = { text?: string; style?: string; onPress?: (v?: string) => void };
type Req = { title?: string; message?: string; secure: boolean; def: string; ok: (v: string) => void; cancel?: () => void };

let show: ((r: Req) => void) | null = null;
const queue: Req[] = [];

if (Platform.OS === 'android') {
  (Alert as any).prompt = (title?: string, message?: string, cb?: ((v: string) => void) | Btn[], type?: string, def?: string) => {
    const req: Req = {
      title, message, secure: type === 'secure-text', def: def || '',
      ok: (v) => { if (typeof cb === 'function') cb(v); else (cb || []).find((b) => b.style !== 'cancel')?.onPress?.(v); },
      cancel: () => { if (Array.isArray(cb)) cb.find((b) => b.style === 'cancel')?.onPress?.(); },
    };
    if (show) show(req); else queue.push(req);
  };
}

export function PromptHost() {
  const [req, setReq] = useState<Req | null>(null);
  const [value, setValue] = useState('');
  useEffect(() => {
    show = (r) => { setValue(r.def); setReq(r); };
    const first = queue.shift();
    if (first) show(first);
    return () => { show = null; };
  }, []);
  if (Platform.OS !== 'android' || !req) return null;
  const close = (submit: boolean) => {
    const r = req;
    setReq(null);
    // Mo tiep hop dang cho (vd. "Mat khau moi" sau "Mat khau hien tai")
    setTimeout(() => { if (submit) r.ok(value); else r.cancel?.(); const next = queue.shift(); if (next && show) show(next); }, 50);
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => close(false)}>
      <KeyboardAvoidingView behavior="height" style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close(false)} />
        <View style={styles.box}>
          {req.title ? <Text style={styles.title}>{req.title}</Text> : null}
          {req.message ? <Text style={styles.message}>{req.message}</Text> : null}
          <TextInput style={styles.input} value={value} onChangeText={setValue} autoFocus secureTextEntry={req.secure}
            autoCapitalize="none" autoCorrect={false} onSubmitEditing={() => close(true)} />
          <View style={styles.row}>
            <TouchableOpacity onPress={() => close(false)} style={styles.btn}><Text style={styles.cancel}>Huỷ</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => close(true)} style={styles.btn}><Text style={styles.ok}>OK</Text></TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 28 },
  box: { backgroundColor: colors.bg, borderRadius: 14, padding: 18 },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  message: { fontSize: 14, color: colors.textMuted, marginTop: 6 },
  input: { borderBottomWidth: 2, borderBottomColor: colors.primary, fontSize: 16, color: colors.text, paddingVertical: 8, marginTop: 14 },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 },
  btn: { paddingHorizontal: 14, paddingVertical: 8 },
  cancel: { fontSize: 15, color: colors.textMuted, fontWeight: '600' },
  ok: { fontSize: 15, color: colors.primary, fontWeight: '700' },
});
