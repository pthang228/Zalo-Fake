import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, KeyboardEvent, LayoutAnimation, Platform, StyleProp, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const IOS = Platform.OS === 'ios';
const KeyboardUp = createContext(false);

// Khung co mep duoi trung mep duoi man hinh, tu nhuong cho cho ban phim.
// - iPhone: truot cung nhip voi ban phim.
// - Android: app ve tran vien (Expo 54) nen cua so khong tu co lai, o nhap se nam duoi ban phim.
//   KeyboardAvoidingView co san thi chua lai 1 khoang ho sau khi dong ban phim nen khong dung.
export function KeyboardRoom({ style, children }: { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const [room, setRoom] = useState(0);
  const nav = useRef(0); // thanh dieu huong Android: chieu cao ban phim bao ve chua tinh phan nay
  nav.current = useSafeAreaInsets().bottom;

  useEffect(() => {
    const move = (next: number, e?: KeyboardEvent) => {
      if (IOS && e?.duration) {
        const duration = Math.max(e.duration, 10);
        LayoutAnimation.configureNext({ duration, update: { duration, type: LayoutAnimation.Types[e.easing] || 'keyboard' } });
      }
      setRoom(next);
    };
    const subs = [
      Keyboard.addListener(IOS ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
        const { screenY, height } = e.endCoordinates;
        move(IOS ? (screenY ? Math.max(0, Dimensions.get('window').height - screenY) : 0) : height + nav.current, e);
      }),
      Keyboard.addListener(IOS ? 'keyboardWillHide' : 'keyboardDidHide', (e) => move(0, e)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);

  return (
    <View style={[style, { paddingBottom: room }]}>
      <KeyboardUp.Provider value={room > 0}>{children}</KeyboardUp.Provider>
    </View>
  );
}

// Thanh sat mep duoi: chua cho cho vach home. Ban phim mo thi thoi, nam sat ban phim nhu Zalo
export function BottomBar({ style, children }: { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  const up = useContext(KeyboardUp);
  return <View style={[style, { paddingBottom: up ? 8 : Math.max(bottom, 8) }]}>{children}</View>;
}
