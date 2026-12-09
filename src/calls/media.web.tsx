// WebRTC tren web (Expo web de thu tren may tinh): dung API cua trinh duyet.
import React, { useEffect, useRef } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';

export type Stream = MediaStream;
export const supported = typeof window !== 'undefined' && !!(window as any).RTCPeerConnection && !!navigator.mediaDevices;

export function createPeer(iceServers: any[]) {
  return new (window as any).RTCPeerConnection({ iceServers });
}

export async function getLocalStream(video: boolean): Promise<Stream> {
  return navigator.mediaDevices.getUserMedia({ audio: true, video: video ? { width: 640, height: 480 } : false });
}

export function switchCamera() { /* web: 1 camera */ }

export function VideoView({ stream, mirror, style, cover }: { stream: Stream | null; mirror?: boolean; style?: StyleProp<ViewStyle>; cover?: boolean }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => { if (ref.current && stream) ref.current.srcObject = stream; }, [stream]);
  if (!stream) return null;
  return (
    <View style={style}>
      {React.createElement('video', {
        ref, autoPlay: true, playsInline: true, muted: !!mirror,
        style: { width: '100%', height: '100%', objectFit: cover ? 'cover' : 'contain', transform: mirror ? 'scaleX(-1)' : undefined, background: '#000' },
      })}
    </View>
  );
}
