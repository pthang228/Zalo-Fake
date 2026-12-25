import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { useAudioRecorder, AudioModule, RecordingPresets } from 'expo-audio';
import type { ApiClient } from '../api/client';
import { isThanks } from '../chat/stickers';
import { colors } from '../theme';
import type { Outgoing, Sticker } from '../types';
import { BottomBar } from './KeyboardRoom';
import { StickerHint } from './StickerHint';

// Thanh nhap tin: chu, anh/video, file, ghi am. Tach khoi man chat de go phim chi ve lai thanh nay, khong ve lai ca danh sach tin.
// Chi gom noi dung roi dua cho onSend; viec gui chay ngam (chat/outbox.ts) nen gui lien tiep khong phai cho.
export const Composer = memo(function Composer({ api, accId, threadId, threadType, hidden, onSend, onStickers, onShortcuts }: {
  api: ApiClient; accId: string; threadId: string; threadType: string;
  hidden: boolean; // dang chon nhieu tin -> an di nhung giu chu dang go
  onSend: (items: Outgoing[]) => void; onStickers: () => void; onShortcuts: () => void;
}) {
  const [text, setText] = useState('');
  const [recording, setRecording] = useState(false);
  const [picking, setPicking] = useState(false);
  const lastTypingSent = useRef(0);
  // Cau "cam on" -> goi y sticker. 'off': cau nay da chon sticker hoac da tat goi y, dung hien lai
  const [hint, setHint] = useState<'on' | 'off' | null>(null);
  const hintEnd = useRef<any>(null);
  useEffect(() => () => clearTimeout(hintEnd.current), []);
  const hideHint = useCallback(() => setHint('off'), []);
  const sendSticker = useCallback(({ url, ...sticker }: Sticker) => { setHint('off'); onSend([{ kind: 'sticker', sticker, url }]); }, [onSend]);

  const onChangeText = (t: string) => {
    setText(t);
    clearTimeout(hintEnd.current);
    const thanks = isThanks(t);
    setHint((h) => (thanks ? h ?? 'on' : null));
    const now = Date.now();
    if (t && now - lastTypingSent.current > 3000) {
      lastTypingSent.current = now;
      api.sendTyping(accId, { threadId, threadType }).catch(() => {});
    }
  };

  const sendText = () => {
    const t = text.trim();
    if (!t) return;
    setText(''); onSend([{ kind: 'text', text: t }]);
    // Vua gui xong van de goi y them it giay: nguoi ta hay gui chu truoc, sticker sau
    if (hint === 'on') hintEnd.current = setTimeout(() => setHint(null), 12000); else setHint(null);
  };

  // quality 1: thu vien chi chep tep ra nen bong bong hien ngay; thu nho + nen anh lam ngam luc gui (chat/shrink.ts)
  const pickAndSend = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Cần quyền', 'Cho phép truy cập thư viện ảnh để gửi.');
    setPicking(true); // nam duoi bang chon anh; chi thay khi bang da dong ma may con dang lay (video dai, anh tren iCloud)
    let result: ImagePicker.ImagePickerResult;
    try {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, selectionLimit: 0, quality: 1,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
      });
    } catch (e: any) { Alert.alert('Không lấy được ảnh', e.message); return; }
    finally { setPicking(false); }
    if (result.canceled || !result.assets?.length) return;
    const items = result.assets.map((a): Outgoing => {
      const video = a.type === 'video';
      return {
        kind: video ? 'video' : 'image',
        asset: {
          uri: a.uri, name: a.fileName || `upload.${video ? 'mp4' : 'jpg'}`, mime: a.mimeType || (video ? 'video/mp4' : 'image/jpeg'),
          width: a.width, height: a.height, size: a.fileSize,
        },
      };
    });
    onSend([...items.filter((x) => x.kind === 'image'), ...items.filter((x) => x.kind === 'video')]);
  };

  const pickDocument = async () => {
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.length) return;
    const f = res.assets[0];
    onSend([{ kind: 'file', asset: { uri: f.uri, name: f.name || 'tailieu', mime: f.mimeType || 'application/octet-stream', size: f.size } }]);
  };

  const startRecording = async () => {
    const perm = await AudioModule.requestRecordingPermissionsAsync();
    if (!perm.granted) return Alert.alert('Cần quyền', 'Cho phép ghi âm để gửi tin nhắn thoại.');
    setRecording(true);
  };

  if (recording) {
    return (
      <Recorder onDone={(uri) => {
        setRecording(false);
        if (uri) onSend([{ kind: 'voice', asset: { uri, name: 'voice.m4a', mime: 'audio/mp4' } }]);
      }} />
    );
  }
  if (hidden) return null;
  return (
    <>
      {picking ? <View style={styles.picking}><ActivityIndicator size="small" color={colors.primary} /><Text style={styles.pickingText}>Đang lấy ảnh…</Text></View> : null}
      {hint === 'on' ? <StickerHint api={api} accId={accId} onPick={sendSticker} onClose={hideHint} /> : null}
      <BottomBar style={styles.bar}>
        <TouchableOpacity style={styles.icon} onPress={onStickers}>
          <Ionicons name="happy-outline" size={26} color={colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.icon} onPress={onShortcuts}>
          <Ionicons name="flash-outline" size={25} color={colors.primary} />
        </TouchableOpacity>
        <TextInput style={styles.input} value={text} onChangeText={onChangeText} placeholder="Tin nhắn" placeholderTextColor={colors.textLight} multiline />
        {text.trim() ? (
          <TouchableOpacity style={styles.send} onPress={sendText}>
            <Ionicons name="send" size={22} color="#fff" />
          </TouchableOpacity>
        ) : (
          <>
            <TouchableOpacity style={styles.icon} onPress={pickDocument}>
              <Ionicons name="ellipsis-horizontal" size={26} color={colors.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.icon} onPress={startRecording}>
              <Ionicons name="mic-outline" size={26} color={colors.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.icon} onPress={pickAndSend}>
              <Ionicons name="image-outline" size={26} color={colors.textMuted} />
            </TouchableOpacity>
          </>
        )}
      </BottomBar>
    </>
  );
});

// Dang ghi am. Tach rieng de may ghi am chi duoc tao khi bam micro, khong phai moi lan mo chat
function Recorder({ onDone }: { onDone: (uri?: string | null) => void }) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [seconds, setSeconds] = useState(0);
  const done = useRef(false);

  useEffect(() => {
    let left = false; let clock: any;
    (async () => {
      try {
        // iOS bat buoc bat che do ghi am truoc
        await AudioModule.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        if (left) return;
        recorder.record();
        clock = setInterval(() => setSeconds((s) => s + 1), 1000);
      } catch (e: any) { if (!left) { Alert.alert('Không ghi âm được', e.message); onDone(); } }
    })();
    return () => { left = true; clearInterval(clock); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder]);

  const finish = async (send: boolean) => {
    if (done.current) return;
    done.current = true;
    try { await recorder.stop(); onDone(send ? recorder.uri : null); }
    catch (e: any) { if (send) Alert.alert('Ghi âm lỗi', e.message); onDone(); }
  };

  return (
    <BottomBar style={styles.bar}>
      <TouchableOpacity style={styles.recBtn} onPress={() => finish(false)}><Text style={styles.recCancel}>Huỷ</Text></TouchableOpacity>
      <Text style={styles.recText}>● Đang ghi âm {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</Text>
      <TouchableOpacity style={styles.send} onPress={() => finish(true)}><Ionicons name="send" size={22} color="#fff" /></TouchableOpacity>
    </BottomBar>
  );
}

const styles = StyleSheet.create({
  picking: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 6, backgroundColor: colors.bg },
  pickingText: { color: colors.textMuted, fontSize: 13 },
  recBtn: { minWidth: 56, height: 38, alignItems: 'center', justifyContent: 'center' },
  recCancel: { color: colors.textMuted, fontSize: 16, fontWeight: '600' },
  recText: { flex: 1, textAlign: 'center', color: colors.danger, fontSize: 15, fontWeight: '600' },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingTop: 8, gap: 4, backgroundColor: colors.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  icon: { padding: 6 },
  input: { flex: 1, fontSize: 16, color: colors.text, maxHeight: 110, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 8, backgroundColor: colors.bgMuted, borderRadius: 20, minHeight: 38 },
  send: { backgroundColor: colors.primary, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginLeft: 2 },
});
