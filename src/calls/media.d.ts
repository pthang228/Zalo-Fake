// Kieu chung cho media.native.tsx (iPhone/Android) va media.web.tsx (web) - Metro tu chon theo nen tang.
import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';

export type Stream = any;
export const supported: boolean;
export function createPeer(iceServers: any[]): any;
export function getLocalStream(video: boolean): Promise<Stream>;
export function switchCamera(stream: Stream | null): void;
export function VideoView(props: { stream: Stream | null; mirror?: boolean; style?: StyleProp<ViewStyle>; cover?: boolean }): React.ReactElement | null;
