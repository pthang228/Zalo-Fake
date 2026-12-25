import React from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import { useProgress } from '../chat/progress';

// Phu len anh / video dang gui. Tai len xong ma may chu con dang chuyen cho Zalo thi quay vong
export function Uploading({ id }: { id?: string }) {
  const p = useProgress(id);
  return p > 0 && p < 100 ? <Text style={styles.percent}>{p}%</Text> : <ActivityIndicator color="#fff" />;
}

const styles = StyleSheet.create({
  percent: { color: '#fff', fontSize: 14, fontWeight: '700' },
});
