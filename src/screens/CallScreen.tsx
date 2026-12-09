import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../state/AppContext';
import { Avatar } from '../components/Avatar';
import { createPeer, getLocalStream, Stream, supported, switchCamera, VideoView } from '../calls/media';
import { LiveCall } from '../types';

type Params = { accountId: string; direction: 'out' | 'in'; callId?: string; threadId: string; name?: string | null; avatar?: string | null; video: boolean };

const STATE_TEXT: Record<string, string> = {
  preparing: 'Đang chuẩn bị…', connecting: 'Đang kết nối…', ringing: 'Đang đổ chuông…', active: '', ended: 'Cuộc gọi đã kết thúc',
};
const REASON: Record<string, string> = {
  rejected: 'Đã từ chối', missed: 'Không trả lời', busy: 'Máy bận', media_failed: 'Mất kết nối âm thanh/hình ảnh',
  start_failed: 'Không gọi được', answer_failed: 'Không nghe máy được',
};
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

// Man hinh cuoc goi: app <-WebRTC-> backend <-> Zalo. Goi di (direction out) hoac vua bam Nghe (in).
export function CallScreen({ route, navigation }: any) {
  const p = route.params as Params;
  const { api, subscribe } = useApp();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<string>('preparing');
  const [reason, setReason] = useState<string | null>(null);
  const [local, setLocal] = useState<Stream | null>(null);
  const [remote, setRemote] = useState<Stream | null>(null);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(p.video);
  const [answeredAt, setAnsweredAt] = useState<number | null>(null);
  const [, tick] = useState(0);
  const callId = useRef<string | undefined>(p.callId);
  const pc = useRef<any>(null);
  const localRef = useRef<Stream | null>(null);
  const done = useRef(false);

  const cleanup = useCallback(() => {
    if (done.current) return;
    done.current = true;
    try { pc.current?.close(); } catch { /* */ }
    localRef.current?.getTracks().forEach((t: any) => t.stop());
  }, []);

  const finish = useCallback((why?: string | null) => {
    setState('ended'); setReason(why || null);
    cleanup();
    setTimeout(() => { if (navigation.canGoBack()) navigation.goBack(); }, 1600);
  }, [cleanup, navigation]);

  // Thiet lap: mic/camera -> offer -> backend -> answer
  useEffect(() => {
    if (!api) return;
    if (!supported) { Alert.alert('Không gọi được', 'Thiết bị / trình duyệt này không hỗ trợ gọi điện.'); navigation.goBack(); return; }
    let cancelled = false;
    (async () => {
      try {
        const stream = await getLocalStream(p.video);
        if (cancelled) { stream.getTracks().forEach((t: any) => t.stop()); return; }
        localRef.current = stream; setLocal(stream);
        const ice = await api.callIce().catch(() => []);
        const peer = createPeer(ice);
        pc.current = peer;
        stream.getTracks().forEach((t: any) => peer.addTrack(t, stream));
        // Goi thoai van mo kenh video (nhan hinh neu ben kia bat camera / nang len video)
        if (!p.video) peer.addTransceiver('video', { direction: 'recvonly' });
        peer.ontrack = (e: any) => { if (e.streams?.[0]) setRemote(e.streams[0]); };
        peer.onconnectionstatechange = () => { if (peer.connectionState === 'failed') finish('media_failed'); };
        const offer = await peer.createOffer({});
        await peer.setLocalDescription(offer);
        await new Promise<void>((resolve) => {
          if (peer.iceGatheringState === 'complete') return resolve();
          const t = setTimeout(resolve, 2500);
          peer.onicegatheringstatechange = () => { if (peer.iceGatheringState === 'complete') { clearTimeout(t); resolve(); } };
        });
        setState(p.direction === 'out' ? 'connecting' : 'connecting');
        const sdp = peer.localDescription.sdp;
        const r = p.direction === 'out'
          ? await api.startCall(p.accountId, { threadId: p.threadId, peerName: p.name, video: p.video, offer: sdp })
          : await api.answerCall(p.accountId, p.callId!, { offer: sdp, video: p.video });
        callId.current = r.call.id;
        await peer.setRemoteDescription({ type: 'answer', sdp: r.answer });
        apply(r.call);
      } catch (e: any) {
        if (!cancelled) { Alert.alert('Không gọi được', e.message); finish('start_failed'); }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  const apply = (c: LiveCall) => {
    if (c.state === 'ended') return finish(c.reason);
    setState(c.state);
    if (c.answeredAt) setAnsweredAt(c.answeredAt);
  };
  useEffect(() => subscribe((ev) => {
    if (ev.type === 'call_state' && ev.call.id === callId.current) apply(ev.call);
  }), [subscribe]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dong ho dem
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  // Roi man hinh khi chua ket thuc -> cup may
  useEffect(() => () => {
    if (!done.current && api && callId.current) api.hangupCall(p.accountId, callId.current).catch(() => {});
    cleanup();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const hangup = async () => {
    if (api && callId.current) api.hangupCall(p.accountId, callId.current).catch(() => {});
    finish('hangup');
  };
  const toggleMic = () => {
    const on = !mic; setMic(on);
    localRef.current?.getAudioTracks().forEach((t: any) => { t.enabled = on; });
    if (api && callId.current) api.callMedia(p.accountId, callId.current, { mic: on }).catch(() => {});
  };
  const toggleCam = () => {
    if (!localRef.current?.getVideoTracks().length) return Alert.alert('Camera', 'Cuộc gọi thoại: muốn gọi video hãy gọi lại bằng nút video.');
    const on = !cam; setCam(on);
    localRef.current?.getVideoTracks().forEach((t: any) => { t.enabled = on; });
    if (api && callId.current) api.callMedia(p.accountId, callId.current, { camera: on }).catch(() => {});
  };

  const hasRemoteVideo = !!remote && (remote as any).getVideoTracks?.().length > 0 && state === 'active';
  const status = state === 'active' ? (answeredAt ? mmss(Math.max(0, Math.round((Date.now() - answeredAt) / 1000))) : '00:00')
    : state === 'ended' ? (reason && REASON[reason]) || STATE_TEXT.ended : STATE_TEXT[state] || '';

  return (
    <View style={styles.root}>
      {hasRemoteVideo ? <VideoView stream={remote} style={StyleSheet.absoluteFill} cover /> : null}
      {/* Tieng ben kia (khong co hinh van phat tieng) */}
      {!hasRemoteVideo && remote ? <VideoView stream={remote} style={styles.hidden} /> : null}
      <View style={[styles.top, { paddingTop: insets.top + 30 }]}>
        {!hasRemoteVideo ? <Avatar uri={p.avatar || null} name={p.name || p.threadId} size={110} /> : null}
        <Text style={[styles.name, hasRemoteVideo && styles.shadow]}>{p.name || p.threadId}</Text>
        <View style={styles.statusRow}>
          {state === 'preparing' || state === 'connecting' ? <ActivityIndicator color="#fff" size="small" /> : null}
          <Text style={[styles.status, hasRemoteVideo && styles.shadow]}>{status}</Text>
        </View>
        <Text style={styles.via}>{p.video ? 'Cuộc gọi video Zalo' : 'Cuộc gọi thoại Zalo'}</Text>
      </View>

      {p.video && local && cam ? <VideoView stream={local} mirror style={[styles.pip, { top: insets.top + 16 }]} cover /> : null}

      <View style={[styles.controls, { paddingBottom: insets.bottom + 28 }]}>
        <Ctl icon={mic ? 'mic' : 'mic-off'} label={mic ? 'Tắt mic' : 'Bật mic'} off={!mic} onPress={toggleMic} />
        {p.video ? <Ctl icon={cam ? 'videocam' : 'videocam-off'} label={cam ? 'Tắt camera' : 'Bật camera'} off={!cam} onPress={toggleCam} /> : null}
        {p.video ? <Ctl icon="camera-reverse" label="Đổi camera" onPress={() => switchCamera(localRef.current)} /> : null}
        <TouchableOpacity style={styles.end} onPress={hangup}>
          <Ionicons name="call" size={30} color="#fff" style={{ transform: [{ rotate: '135deg' }] }} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

function Ctl({ icon, label, onPress, off }: { icon: any; label: string; onPress: () => void; off?: boolean }) {
  return (
    <TouchableOpacity style={styles.ctl} onPress={onPress}>
      <View style={[styles.ctlBtn, off && styles.ctlOff]}><Ionicons name={icon} size={26} color={off ? '#12232E' : '#fff'} /></View>
      <Text style={styles.ctlText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#12232E' },
  hidden: { width: 1, height: 1, opacity: 0, position: 'absolute' },
  top: { alignItems: 'center', gap: 10 },
  name: { color: '#fff', fontSize: 26, fontWeight: '700', marginTop: 8 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  status: { color: 'rgba(255,255,255,0.85)', fontSize: 16 },
  via: { color: 'rgba(255,255,255,0.5)', fontSize: 13 },
  shadow: { textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 },
  pip: { position: 'absolute', right: 16, width: 110, height: 160, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000' },
  controls: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'flex-end' },
  ctl: { alignItems: 'center', width: 74 },
  ctlBtn: { width: 58, height: 58, borderRadius: 29, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  ctlOff: { backgroundColor: '#fff' },
  ctlText: { color: '#fff', fontSize: 12, marginTop: 6, textAlign: 'center' },
  end: { width: 66, height: 66, borderRadius: 33, backgroundColor: '#E4483B', alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
});
