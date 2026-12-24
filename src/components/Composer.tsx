import React, { memo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { useAudioRecorder, AudioModule, RecordingPresets } from 'expo-audio';
import type { ApiClient } from '../api/client';
import { colors } from '../theme';

// Thanh nhap tin: chu, anh/video, file, ghi am. Tach khoi man chat de go phim chi ve lai thanh nay, khong ve lai ca danh sach tin.
export const Composer = memo(function Composer({ api, accId, threadId, threadType, replyToId, hidden, onSent, onStickers, onShortcuts }: {
  api: ApiClient; accId: string; threadId: string; threadType: string;
  replyToId?: string; hidden: boolean; // hidden: dang chon nhieu tin -> an di nhung giu chu dang go
  onSent: () => void; onStickers: () => void; onShortcuts: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const lastTypingSent = useRef(0);

  const onChangeText = (t: string) => {
    setText(t);
    const now = Date.now();
    if (t && now - lastTypingSent.current > 3000) {
      lastTypingSent.current = now;
      api.sendTyping(accId, { threadId, threadType }).catch(() => {});
    }
  };

  const onSend = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setText(''); onSent(); setSending(true);
    try { await api.sendMessage(accId, { threadId, threadType, text: t, replyToMsgId: replyToId }); }
    catch { setText(t); } finally { setSending(false); }
  };

  const pickAndSend = async () => {
    if (uploading) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Cần quyền', 'Cho phép truy cập thư viện ảnh để gửi.');
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, selectionLimit: 0, quality: 0.85,
    });
    if (result.canceled || !result.assets?.length) return;
    const toAsset = (a: any, kind: 'image' | 'video') => ({
      uri: a.uri, name: a.fileName || `upload.${kind === 'video' ? 'mp4' : 'jpg'}`,
      mime: a.mimeType || (kind === 'video' ? 'video/mp4' : 'image/jpeg'), width: a.width, height: a.height,
    });
    const images = result.assets.filter((a) => a.type !== 'video').map((a) => toAsset(a, 'image'));
    const videos = result.assets.filter((a) => a.type === 'video').map((a) => toAsset(a, 'video'));
    setUploading(true);
    try {
      for (let i = 0; i < images.length; i += 15) {
        await api.sendMedia(accId, { assets: images.slice(i, i + 15), kind: 'image', threadId, threadType });
      }
      for (const v of videos) {
        await api.sendMedia(accId, { assets: [v], kind: 'video', threadId, threadType });
      }
    } catch (e: any) { Alert.alert('Gửi thất bại', e.message); } finally { setUploading(false); }
  };

  const pickDocument = async () => {
    if (uploading) return;
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.length) return;
    const f = res.assets[0];
    setUploading(true);
    try {
      await api.sendMedia(accId, {
        assets: [{ uri: f.uri, name: f.name || 'tailieu', mime: f.mimeType || 'application/octet-stream' }],
        kind: 'file', threadId, threadType,
      });
    } catch (e: any) { Alert.alert('Gửi thất bại', e.message); } finally { setUploading(false); }
  };

  const toggleRecording = async () => {
    if (recording) {
      setRecording(false);
      try {
        await recorder.stop();
        const uri = recorder.uri;
        if (uri) {
          setUploading(true);
          await api.sendVoice(accId, { uri, name: 'voice.m4a', mime: 'audio/mp4', threadId, threadType });
        }
      } catch (e: any) { Alert.alert('Ghi âm lỗi', e.message); } finally { setUploading(false); }
    } else {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) return Alert.alert('Cần quyền', 'Cho phép ghi âm để gửi tin nhắn thoại.');
      try {
        // iOS bat buoc bat che do ghi am truoc
        await AudioModule.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
        setRecording(true);
      } catch (e: any) { Alert.alert('Không ghi âm được', e.message); }
    }
  };

  return (
    <>
      {recording ? <Text style={styles.recordingHint}>● Đang ghi âm... chạm ⏹ để gửi</Text> : null}
      {hidden ? null : (
        <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
          <TouchableOpacity style={styles.icon} onPress={onStickers}>
            <Ionicons name="happy-outline" size={26} color={colors.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.icon} onPress={onShortcuts}>
            <Ionicons name="flash-outline" size={25} color={colors.primary} />
          </TouchableOpacity>
          <TextInput style={styles.input} value={text} onChangeText={onChangeText} placeholder="Tin nhắn" placeholderTextColor={colors.textLight} multiline />
          {text.trim() ? (
            <TouchableOpacity style={styles.send} onPress={onSend} disabled={sending}>
              <Ionicons name="send" size={22} color="#fff" />
            </TouchableOpacity>
          ) : uploading ? (
            <View style={styles.icon}><ActivityIndicator size="small" color={colors.primary} /></View>
          ) : (
            <>
              <TouchableOpacity style={styles.icon} onPress={pickDocument}>
                <Ionicons name="ellipsis-horizontal" size={26} color={colors.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.icon} onPress={toggleRecording}>
                <Ionicons name={recording ? 'stop-circle' : 'mic-outline'} size={26} color={recording ? colors.danger : colors.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.icon} onPress={pickAndSend}>
                <Ionicons name="image-outline" size={26} color={colors.textMuted} />
              </TouchableOpacity>
            </>
          )}
        </View>
      )}
    </>
  );
});

const styles = StyleSheet.create({
  recordingHint: { textAlign: 'center', color: colors.danger, fontSize: 13, paddingVertical: 4, backgroundColor: '#FFF0F0' },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingTop: 8, gap: 4, backgroundColor: colors.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  icon: { padding: 6 },
  input: { flex: 1, fontSize: 16, color: colors.text, maxHeight: 110, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 8, backgroundColor: colors.bgMuted, borderRadius: 20, minHeight: 38 },
  send: { backgroundColor: colors.primary, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginLeft: 2 },
});
