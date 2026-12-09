import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LiveCall } from '../types';
import { Avatar } from './Avatar';
import { colors } from '../theme';

// Cuoc goi den toan man hinh: Nghe (thoai / video) hoac Tu choi. Nguoi khong co quyen gui chi xem.
export function IncomingCallModal({ call, accountName, canAnswer, onAnswer, onReject, onDismiss }: {
  call: LiveCall | null; accountName?: string | null; canAnswer: boolean;
  onAnswer: (video: boolean) => void; onReject: () => Promise<void> | void; onDismiss: () => void;
}) {
  const pulse = useRef(new Animated.Value(1)).current;
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!call) return;
    setBusy(false);
    const anim = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.1, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    anim.start();
    return () => anim.stop();
  }, [call, pulse]);

  if (!call) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.overlay}>
        <View style={styles.top}>
          <Text style={styles.callType}>{call.video ? 'Cuộc gọi video đến' : 'Cuộc gọi thoại đến'}</Text>
          {accountName ? <Text style={styles.via}>qua Zalo {accountName}</Text> : null}
          <Animated.View style={{ transform: [{ scale: pulse }], marginVertical: 28 }}>
            <Avatar uri={null} name={call.peerName || call.peerId} size={120} />
          </Animated.View>
          <Text style={styles.name}>{call.peerName || call.peerId || 'Không rõ'}</Text>
          <Text style={styles.sub}>Đang gọi…</Text>
          {!canAnswer ? <Text style={styles.warn}>Bạn chỉ được xem Zalo này, không nghe máy được.</Text> : null}
        </View>

        <View style={styles.actions}>
          {canAnswer ? (
            <>
              <Btn color="#E4483B" icon="call" rotate label="Từ chối" disabled={busy} onPress={async () => { setBusy(true); await onReject(); }} />
              {call.video ? <Btn color="#0068FF" icon="videocam" label="Nghe video" disabled={busy} onPress={() => onAnswer(true)} /> : null}
              <Btn color="#22C55E" icon="call" label={call.video ? 'Chỉ nghe' : 'Nghe'} disabled={busy} onPress={() => onAnswer(false)} />
            </>
          ) : (
            <Btn color="rgba(255,255,255,0.2)" icon="close" label="Đóng" onPress={onDismiss} />
          )}
        </View>
        {busy ? <ActivityIndicator color="#fff" style={{ position: 'absolute', bottom: 30, alignSelf: 'center' }} /> : null}
      </View>
    </Modal>
  );
}

function Btn({ color, icon, label, onPress, rotate, disabled }: { color: string; icon: any; label: string; onPress: () => void; rotate?: boolean; disabled?: boolean }) {
  return (
    <TouchableOpacity style={styles.btn} onPress={onPress} disabled={disabled}>
      <View style={[styles.circle, { backgroundColor: color }]}>
        <Ionicons name={icon} size={30} color="#fff" style={rotate ? { transform: [{ rotate: '135deg' }] } : undefined} />
      </View>
      <Text style={styles.btnLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.callBg, justifyContent: 'space-between', paddingVertical: 80 },
  top: { alignItems: 'center', paddingHorizontal: 24 },
  callType: { color: 'rgba(255,255,255,0.75)', fontSize: 16 },
  via: { color: 'rgba(255,255,255,0.5)', fontSize: 13, marginTop: 4 },
  name: { color: '#fff', fontSize: 28, fontWeight: '700' },
  sub: { color: 'rgba(255,255,255,0.7)', fontSize: 15, marginTop: 6 },
  warn: { color: '#FCD34D', fontSize: 13, marginTop: 16, textAlign: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'space-evenly', paddingHorizontal: 24 },
  btn: { alignItems: 'center', width: 90 },
  circle: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  btnLabel: { color: '#fff', fontSize: 14, marginTop: 8 },
});
