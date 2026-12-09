// WebRTC tren iPhone / Android (react-native-webrtc). Ban web: media.web.tsx
import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import { RTCPeerConnection, RTCView, mediaDevices, MediaStream } from 'react-native-webrtc';

export type Stream = MediaStream;
export const supported = true;

export function createPeer(iceServers: any[]) {
  return new RTCPeerConnection({ iceServers }) as any;
}

export async function getLocalStream(video: boolean): Promise<Stream> {
  return (await mediaDevices.getUserMedia({ audio: true, video: video ? { facingMode: 'user', width: 640, height: 480, frameRate: 24 } : false })) as MediaStream;
}

export function switchCamera(stream: Stream | null) {
  const t: any = stream?.getVideoTracks?.()[0];
  t?._switchCamera?.();
}

export function VideoView({ stream, mirror, style, cover }: { stream: Stream | null; mirror?: boolean; style?: StyleProp<ViewStyle>; cover?: boolean }) {
  if (!stream) return null;
  return <RTCView streamURL={(stream as any).toURL()} mirror={mirror} objectFit={cover ? 'cover' : 'contain'} style={style} zOrder={mirror ? 1 : 0} />;
}
