import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, GestureResponderEvent, Modal, PanResponder, PanResponderGestureState, Platform, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';

export interface ViewImage { id: string; thumb: string; full: string }
export interface Viewing { list: ViewImage[]; at: number }
interface PageProps { image: ViewImage; width: number; height: number; onClose: () => void; onZoom: (on: boolean) => void }

const BIG = 2.5;    // cham 2 lan
const MOST = 5;     // chum het co

// Xem anh toan man hinh kieu Zalo: vuot ngang sang anh khac cua hoi thoai, chum 2 ngon hoac cham 2 lan de phong to.
// Hien ngay anh nho da tai, anh net thay vao khi xong. Ca man chat dung chung 1 cai.
export function ImageViewer({ viewing, onClose }: { viewing: Viewing | null; onClose: () => void }) {
  const last = useRef(viewing);
  if (viewing) last.current = viewing; // dang mo dan ra: van giu anh cuoi, khong tat phut
  return (
    <Modal visible={!!viewing} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      {last.current ? <Pages {...last.current} onClose={onClose} /> : null}
    </Modal>
  );
}

function Pages({ list, at, onClose }: Viewing & { onClose: () => void }) {
  const win = useWindowDimensions();
  const [{ width, height }, setSize] = useState({ width: win.width, height: win.height });
  const insets = useSafeAreaInsets();
  const [now, setNow] = useState(at);
  const [zoomed, setZoomed] = useState(false);
  const renderItem = useCallback(({ item }: { item: ViewImage }) => (
    <Page image={item} width={width} height={height} onClose={onClose} onZoom={setZoomed} />
  ), [width, height, onClose]);
  return (
    <View style={styles.bg} onLayout={(e) => {
      const l = e.nativeEvent.layout;
      if (l.width && l.height && (l.width !== width || l.height !== height)) setSize({ width: l.width, height: l.height });
    }}>
      <FlatList
        data={list}
        keyExtractor={(x) => x.id}
        renderItem={renderItem}
        horizontal
        pagingEnabled
        scrollEnabled={!zoomed || Platform.OS === 'ios'} // iPhone tu biet: keo het mep anh moi sang anh khac
        initialScrollIndex={at}
        getItemLayout={(_d, index) => ({ length: width, offset: width * index, index })}
        initialNumToRender={1}
        maxToRenderPerBatch={2}
        windowSize={3}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={50}
        onScroll={(e) => setNow(Math.max(0, Math.min(list.length - 1, Math.round(e.nativeEvent.contentOffset.x / width))))}
      />
      <View pointerEvents="box-none" style={[styles.top, { top: insets.top + 6 }]}>
        <Text style={styles.count}>{list.length > 1 ? `${now + 1}/${list.length}` : ''}</Text>
        <TouchableOpacity onPress={onClose} hitSlop={12} style={styles.close}><Ionicons name="close" size={28} color="#fff" /></TouchableOpacity>
      </View>
    </View>
  );
}

// 1 cham: dong (dang phong to thi thoi). 2 cham: phong to dung cho cham / thu lai
function useTaps(zoomed: { current: boolean }, onClose: () => void, zoom: (x: number, y: number) => void) {
  const timer = useRef<any>(null);
  return (e: GestureResponderEvent) => {
    const { pageX, pageY } = e.nativeEvent; // luc chua phong to, anh phu kin man hinh nen day cung la toa do trong anh
    if (timer.current) { clearTimeout(timer.current); timer.current = null; zoom(pageX, pageY); return; }
    timer.current = setTimeout(() => { timer.current = null; if (!zoomed.current) onClose(); }, 250);
  };
}

// Binh thuong anh duoc giai ma vua man hinh cho nhe. sharp (da phong to): phu them ban du so diem de doc duoc chu nho
function Photo({ image, width, height, sharp }: { image: ViewImage; width: number; height: number; sharp: boolean }) {
  const [ratio, setRatio] = useState(0);
  const w = Math.min(width, height * ratio); const h = ratio ? w / ratio : 0;
  return (
    <View style={{ width, height }} pointerEvents="none">
      <Image source={{ uri: image.full }} placeholder={{ uri: image.thumb }} placeholderContentFit="contain"
        style={{ width, height }} contentFit="contain" cachePolicy="memory-disk"
        onLoad={(e) => { if (e.source.width && e.source.height) setRatio(e.source.width / e.source.height); }} />
      {/* Android: 'fill' + cho phep thu nho = thu vien chi thu nho khi anh lon qua muc may ve duoc (tranh vang app) */}
      {sharp && ratio ? (
        <Image source={{ uri: image.full }} contentFit="fill" allowDownscaling={Platform.OS === 'android'} cachePolicy="memory-disk"
          style={{ position: 'absolute', width: w, height: h, left: (width - w) / 2, top: (height - h) / 2 }} />
      ) : null}
    </View>
  );
}

// iPhone: ScrollView cua he thong tu lo phong to, quan tinh, nay lai. Keo xuong qua tay thi dong
function ScrollPage({ image, width, height, onClose, onZoom }: PageProps) {
  const ref = useRef<ScrollView>(null);
  const zoomed = useRef(false);
  const [sharp, setSharp] = useState(false);
  const tap = useTaps(zoomed, onClose, (x, y) => {
    const s = zoomed.current ? 1 : BIG;
    (ref.current as any)?.scrollResponderZoomTo({ x: zoomed.current ? 0 : x - width / s / 2, y: zoomed.current ? 0 : y - height / s / 2, width: width / s, height: height / s, animated: true });
  });
  return (
    <ScrollView
      ref={ref} style={{ width, height }} contentContainerStyle={{ width, height }}
      minimumZoomScale={1} maximumZoomScale={MOST} centerContent alwaysBounceVertical alwaysBounceHorizontal={false}
      contentInsetAdjustmentBehavior="never" showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      onScroll={(e) => {
        const on = (e.nativeEvent.zoomScale ?? 1) > 1.02;
        if (on !== zoomed.current) { zoomed.current = on; onZoom(on); if (on) setSharp(true); }
      }}
      onScrollEndDrag={(e) => { if (!zoomed.current && Math.abs(e.nativeEvent.contentOffset?.y ?? 0) > 90) onClose(); }}
    >
      <Pressable onPress={tap}><Photo image={image} width={width} height={height} sharp={sharp} /></Pressable>
    </ScrollView>
  );
}

// Android: ScrollView khong phong to duoc -> tu tinh theo ngon tay
function PinchPage({ image, width, height, onClose, onZoom }: PageProps) {
  const zoomed = useRef(false);
  const [sharp, setSharp] = useState(false);
  const v = useRef({ s: new Animated.Value(1), x: new Animated.Value(0), y: new Animated.Value(0) }).current;
  const now = useRef({ s: 1, x: 0, y: 0 }).current;
  const show = (s: number, x: number, y: number, smooth = false) => {
    const limit = (n: number, side: number) => { const most = ((s - 1) * side) / 2; return Math.max(-most, Math.min(most, n)); };
    now.s = s; now.x = limit(x, width); now.y = limit(y, height);
    (['s', 'x', 'y'] as const).forEach((k) => {
      if (smooth) Animated.timing(v[k], { toValue: now[k], duration: 180, useNativeDriver: false }).start();
      else v[k].setValue(now[k]);
    });
    if (s > 1.02 !== zoomed.current) { zoomed.current = s > 1.02; onZoom(zoomed.current); if (zoomed.current) setSharp(true); }
  };
  const showRef = useRef(show); showRef.current = show;
  const tap = useTaps(zoomed, onClose, (x, y) => (zoomed.current ? show(1, 0, 0, true) : show(BIG, (width / 2 - x) * (BIG - 1), (height / 2 - y) * (BIG - 1), true)));

  const pan = useMemo(() => {
    // Moc luc dat / nhac ngon: do phong, vi tri, khoang cach 2 ngon, diem giua 2 ngon (tinh tu tam man hinh)
    const from = { s: 1, x: 0, y: 0, d: 0, cx: 0, cy: 0, gx: 0, gy: 0 };
    const two = (e: GestureResponderEvent) => e.nativeEvent.touches.length > 1;
    const grab = (e: GestureResponderEvent, g: PanResponderGestureState) => two(e) || (now.s > 1.02 && Math.abs(g.dx) + Math.abs(g.dy) > 4);
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: two,
      onMoveShouldSetPanResponder: grab,
      onMoveShouldSetPanResponderCapture: grab,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => { Object.assign(from, now, { d: 0, cx: 0, cy: 0, gx: 0, gy: 0 }); },
      onPanResponderMove: (e, g) => {
        const [a, b] = e.nativeEvent.touches;
        const d = a && b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0;
        // Vua dat them / nhac bot 1 ngon -> tinh lai tu cho dang dung, khong giat
        if (!d !== !from.d) {
          Object.assign(from, now, { d, gx: g.dx, gy: g.dy, cx: d ? (a.pageX + b.pageX) / 2 - width / 2 : 0, cy: d ? (a.pageY + b.pageY) / 2 - height / 2 : 0 });
        }
        const s = d ? Math.max(1, Math.min(MOST, (from.s * d) / from.d)) : now.s;
        const k = s / from.s;
        showRef.current(s, from.cx + (from.x - from.cx) * k + g.dx - from.gx, from.cy + (from.y - from.cy) * k + g.dy - from.gy);
      },
      onPanResponderRelease: () => { if (now.s < 1.1) showRef.current(1, 0, 0, true); },
    });
  }, [now, width, height]);

  return (
    <View style={{ width, height, overflow: 'hidden' }} {...pan.panHandlers}>
      <Animated.View style={{ transform: [{ translateX: v.x }, { translateY: v.y }, { scale: v.s }] }}>
        <Pressable onPress={tap}><Photo image={image} width={width} height={height} sharp={sharp} /></Pressable>
      </Animated.View>
    </View>
  );
}

const Page = Platform.OS === 'ios' ? ScrollPage : PinchPage;

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: '#000', userSelect: 'none' },
  top: { position: 'absolute', left: 0, right: 0, height: 44, alignItems: 'center', justifyContent: 'center' },
  count: { color: '#fff', fontSize: 16, fontWeight: '600' },
  close: { position: 'absolute', right: 14, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
});
