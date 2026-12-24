import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';

export type ViewImage = { thumb: string; full: string };

// Xem anh toan man hinh: hien ngay anh nho da tai, anh net thay vao khi xong.
// Ca man chat dung chung 1 cai (truoc day moi tin mang theo 1 cua so rieng)
export function ImageViewer({ image, onClose }: { image: ViewImage | null; onClose: () => void }) {
  return (
    <Modal visible={!!image} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.bg} onPress={onClose}>
        {image ? (
          <Image source={{ uri: image.full }} placeholder={{ uri: image.thumb }} placeholderContentFit="contain"
            style={styles.img} contentFit="contain" cachePolicy="memory-disk" />
        ) : null}
        <View style={styles.close}><Ionicons name="close" size={30} color="#fff" /></View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' },
  img: { width: '100%', height: '80%' },
  close: { position: 'absolute', top: 50, right: 20 },
});
