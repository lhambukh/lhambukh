import React, { createContext, useCallback, useContext, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { theme } from '../theme';

type Toast = { id: number; message: string; kind: 'success' | 'error' | 'info' };
type Ctx = { show: (message: string, kind?: Toast['kind']) => void };

const ToastCtx = createContext<Ctx>({ show: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const show = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, message, kind }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 2800);
  }, []);

  return (
    <ToastCtx.Provider value={{ show }}>
      {children}
      <View pointerEvents="none" style={styles.host}>
        {toasts.map(t => (
          <Animated.View
            key={t.id}
            entering={FadeIn.duration(220)}
            exiting={FadeOut.duration(220)}
            style={[
              styles.toast,
              t.kind === 'success' && { backgroundColor: theme.color.brandSecondary },
              t.kind === 'error' && { backgroundColor: theme.color.error },
              t.kind === 'info' && { backgroundColor: theme.color.surfaceInverse },
            ]}
            testID={`toast-${t.kind}`}
          >
            <Text style={styles.toastEmoji}>
              {t.kind === 'success' ? '😻' : t.kind === 'error' ? '🙀' : '🐾'}
            </Text>
            <Text style={styles.toastText} numberOfLines={3}>{t.message}</Text>
          </Animated.View>
        ))}
      </View>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  return useContext(ToastCtx);
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    top: 60,
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: 8,
    zIndex: 9999,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 999,
    maxWidth: '90%',
    ...theme.shadow.card,
  },
  toastEmoji: { fontSize: 18 },
  toastText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
});
