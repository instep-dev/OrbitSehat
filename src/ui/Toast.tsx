import { Pressable, StyleSheet, Text } from 'react-native';

import { colors } from './theme';
import type { ToastLevel, ToastState } from './toastModel';
import { inter } from './typography';

const PALETTE: Record<ToastLevel, { background: string; text: string }> = {
  info: { background: '#dbe9ff', text: '#123f7a' },
  success: { background: '#d9f5e3', text: '#14532d' },
  warning: { background: '#ffedcc', text: '#7a4504' },
  error: { background: colors.dangerSurface, text: colors.danger },
};

/** Toast melayang di atas konten; ketuk untuk menutup. `top` = jarak dari tepi atas (di bawah status bar). */
export function ToastHost(props: { toast: ToastState | null; top: number; onDismiss: () => void }) {
  if (!props.toast) return null;
  const palette = PALETTE[props.toast.level];
  return (
    <Pressable
      onPress={props.onDismiss}
      accessibilityRole="alert"
      style={[styles.toast, { top: props.top, backgroundColor: palette.background }]}
    >
      <Text style={[styles.text, { color: palette.text }]}>{props.toast.text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 10,
    elevation: 12,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  text: { fontFamily: inter.regular, fontSize: 13, letterSpacing: -0.08, lineHeight: 18 },
});
