// Tren WEB (Expo web de thu tren may tinh), Alert.alert / Alert.prompt cua React Native khong lam gi.
// Thay bang hop thoai cua trinh duyet de cac nut xac nhan van dung duoc. Tren iPhone khong anh huong.
import { Alert, Platform } from 'react-native';

type Btn = { text?: string; style?: string; onPress?: (v?: string) => void };

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  const text = (title?: string, message?: string) => [title, message].filter(Boolean).join('\n\n');
  (Alert as any).alert = (title?: string, message?: string, buttons?: Btn[]) => {
    const btns = (buttons || []).filter(Boolean);
    const actions = btns.filter((b) => b.style !== 'cancel');
    if (!btns.length || (btns.length === 1 && !actions.length)) { window.alert(text(title, message)); btns[0]?.onPress?.(); return; }
    if (actions.length === 1) {
      if (btns.length === 1) { window.alert(text(title, message)); actions[0].onPress?.(); return; }
      if (window.confirm(`${text(title, message)}\n\n[OK] = ${actions[0].text}`)) actions[0].onPress?.();
      else btns.find((b) => b.style === 'cancel')?.onPress?.();
      return;
    }
    // Nhieu lua chon: go so thu tu
    const list = actions.map((b, i) => `${i + 1}. ${b.text}`).join('\n');
    const pick = window.prompt(`${text(title, message)}\n\n${list}\n\nGõ số để chọn (bỏ trống = huỷ):`);
    const i = Number(pick) - 1;
    if (actions[i]) actions[i].onPress?.();
  };
  (Alert as any).prompt = (title?: string, message?: string, cb?: ((v: string) => void) | Btn[], _type?: string, def?: string) => {
    const v = window.prompt(text(title, message), def || '');
    if (v == null) return;
    if (typeof cb === 'function') cb(v);
    else (cb || []).find((b) => b.style !== 'cancel')?.onPress?.(v);
  };
}
