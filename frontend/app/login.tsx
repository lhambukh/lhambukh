import React, { useEffect, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useAuth } from '@/src/auth/AuthProvider';
import { useToast } from '@/src/components/Toast';
import { api } from '@/src/api/client';
import { theme } from '@/src/theme';

type PublicSettings = { app_name: string; tagline: string; logo_data: string | null };

export default function Login() {
  const { login } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState<PublicSettings>({
    app_name: 'MeowMail',
    tagline: 'Purr-sonal letters between two friends',
    logo_data: null,
  });

  useEffect(() => {
    api.get<PublicSettings>('/settings/public')
      .then(setSettings)
      .catch(() => {});
  }, []);

  const onSubmit = async () => {
    if (!email || !password) {
      toast.show('Please enter email and password', 'error');
      return;
    }
    setBusy(true);
    try {
      await login(email.trim(), password);
      toast.show('Welcome back! Meow~', 'success');
      router.replace('/(tabs)/inbox');
    } catch (e: any) {
      toast.show(e?.message || 'Login failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <LinearGradient colors={[theme.color.brand, theme.color.brandSecondary, theme.color.brandPrimary]} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <Animated.View entering={FadeInDown.duration(500)} style={styles.hero}>
              <View style={styles.logoWrap}>
                {settings.logo_data ? (
                  <Image source={{ uri: settings.logo_data }} style={styles.logoImage} />
                ) : (
                  <Text style={styles.logoEmoji}>🐱</Text>
                )}
              </View>
              <Text style={styles.title}>{settings.app_name}</Text>
              <Text style={styles.subtitle}>{settings.tagline}</Text>
            </Animated.View>

            <Animated.View entering={FadeInDown.delay(120).duration(500)} style={styles.card}>
              <Text style={styles.cardTitle}>Sign in</Text>
              <Text style={styles.label}>Email</Text>
              <TextInput
                testID="login-email-input"
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                placeholder="hello@meowmail.com"
                placeholderTextColor="#94a3b8"
              />
              <Text style={styles.label}>Password</Text>
              <TextInput
                testID="login-password-input"
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                placeholder="••••••••"
                placeholderTextColor="#94a3b8"
              />

              <Pressable
                testID="login-submit-button"
                onPress={onSubmit}
                disabled={busy}
                style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>🐾  Enter the mailbox</Text>
                )}
              </Pressable>

              <Text style={styles.hint}>
                New here? Ask your admin cat for an invite 😸
              </Text>
              <Text style={styles.hint}>
                Demo: alice@meowmail.com / AliceCat123!
              </Text>
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, padding: 20, justifyContent: 'center' },
  hero: { alignItems: 'center', marginBottom: 24 },
  logoWrap: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    overflow: 'hidden',
    ...theme.shadow.card,
  },
  logoImage: { width: 92, height: 92, borderRadius: 46 },
  logoEmoji: { fontSize: 52 },
  title: { fontSize: 36, fontWeight: '900', color: '#fff', letterSpacing: 0.5 },
  subtitle: { color: '#fff', opacity: 0.92, marginTop: 6, fontWeight: '600' },
  card: {
    backgroundColor: '#fff',
    borderRadius: 24,
    padding: 20,
    gap: 8,
    ...theme.shadow.card,
  },
  cardTitle: { fontSize: 22, fontWeight: '800', color: theme.color.onSurface, marginBottom: 8 },
  label: { color: theme.color.muted, fontWeight: '700', marginTop: 4 },
  input: {
    backgroundColor: theme.color.surfaceTertiary,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: theme.color.onSurface,
  },
  primaryBtn: {
    marginTop: 12,
    backgroundColor: theme.color.brandPrimary,
    borderRadius: 999,
    paddingVertical: 16,
    alignItems: 'center',
    ...theme.shadow.fab,
  },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  hint: { textAlign: 'center', color: theme.color.muted, fontSize: 12, marginTop: 6 },
});
