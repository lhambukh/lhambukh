import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
  Easing,
} from 'react-native-reanimated';
import { api, Letter } from '@/src/api/client';
import { CatAvatar } from '@/src/components/CatAvatar';
import { theme, paperFor } from '@/src/theme';
import { useToast } from '@/src/components/Toast';
import { RenderBlock } from './compose';

export default function ReadLetter() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const [letter, setLetter] = useState<Letter | null>(null);
  const [loading, setLoading] = useState(true);
  const [opened, setOpened] = useState(false);

  const flap = useSharedValue(0);
  const letterY = useSharedValue(80);
  const letterOpacity = useSharedValue(0);
  const envOpacity = useSharedValue(1);

  useEffect(() => {
    (async () => {
      try {
        const l = await api.get<Letter>(`/letters/${id}`);
        setLetter(l);
        // start opening sequence
        setTimeout(() => {
          flap.value = withTiming(-180, { duration: 700, easing: Easing.inOut(Easing.cubic) });
          envOpacity.value = withDelay(700, withTiming(0, { duration: 400 }));
          letterY.value = withDelay(500, withTiming(0, { duration: 700, easing: Easing.out(Easing.cubic) }));
          letterOpacity.value = withDelay(500, withTiming(1, { duration: 600 }));
          setTimeout(() => setOpened(true), 1400);
        }, 300);
        // mark as read if recipient
        api.post(`/letters/${id}/read`).catch(() => {});
      } catch (e: any) {
        toast.show(e?.message || 'Failed to load', 'error');
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const flapStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 800 }, { rotateX: `${flap.value}deg` }],
  }));
  const envStyle = useAnimatedStyle(() => ({ opacity: envOpacity.value }));
  const letterStyle = useAnimatedStyle(() => ({
    opacity: letterOpacity.value,
    transform: [{ translateY: letterY.value }],
  }));

  if (loading || !letter) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color={theme.color.brandPrimary} />
      </SafeAreaView>
    );
  }

  const paper = paperFor(letter.paper_theme);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: paper.bg }]}>
      <View style={styles.topBar}>
        <Pressable testID="reader-back" onPress={() => router.back()} style={styles.topBtn}>
          <Text style={{ fontSize: 20 }}>‹</Text>
        </Pressable>
        <Text style={styles.topTitle} numberOfLines={1}>{letter.title}</Text>
        <View style={{ width: 40 }} />
      </View>

      {!opened && (
        <Animated.View style={[styles.envelopeWrap, envStyle]} pointerEvents="none">
          <View style={styles.envelope}>
            <View style={styles.envBody} />
            <Animated.View style={[styles.envFlap, flapStyle]} />
            <View style={styles.wax}><Text style={{ fontSize: 22 }}>🐾</Text></View>
          </View>
          <Text style={styles.envHint}>Opening your letter…</Text>
        </Animated.View>
      )}

      <Animated.View style={[{ flex: 1 }, letterStyle]}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 140 }}>
          <View style={styles.senderRow}>
            <CatAvatar avatarKey={letter.sender?.avatar_key} size={44} />
            <View style={{ marginLeft: 10, flex: 1 }}>
              <Text style={[styles.senderName, { color: paper.text }]}>From: {letter.sender?.display_name}</Text>
              <Text style={[styles.sentDate, { color: paper.text }]}>{letter.sent_at ? new Date(letter.sent_at).toLocaleString() : ''}</Text>
            </View>
          </View>
          {letter.reply_to_letter_id ? (
            <Text style={[styles.replyTag, { color: paper.text }]}>In reply to a previous letter</Text>
          ) : null}
          <Text style={[styles.titleText, { color: paper.text }]}>{letter.title}</Text>
          {!!letter.greeting && <Text style={[styles.greeting, { color: paper.text }]}>{letter.greeting}</Text>}
          {letter.blocks.map((b, i) => <RenderBlock key={b.id || i} block={b} paperText={paper.text} />)}
          {!!letter.closing_message && <Text style={[styles.greeting, { color: paper.text, marginTop: 20 }]}>{letter.closing_message}</Text>}
          {!!letter.signature && <Text style={[styles.signature, { color: paper.text }]}>{letter.signature}</Text>}
        </ScrollView>

        <View style={styles.bottomBar}>
          <Pressable
            testID="reply-btn"
            onPress={() => router.replace({ pathname: '/letters/compose', params: { replyTo: letter.id } })}
            style={styles.replyBtn}
          >
            <Text style={styles.replyBtnText}>✉️  Reply</Text>
          </Pressable>
        </View>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.surface },
  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 12, paddingVertical: 8,
  },
  topBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.6)' },
  topTitle: { fontWeight: '900', fontSize: 16, flex: 1, textAlign: 'center' },
  envelopeWrap: {
    position: 'absolute', top: 120, left: 0, right: 0, alignItems: 'center', zIndex: 10,
  },
  envelope: {
    width: 260, height: 170, backgroundColor: theme.color.brand,
    borderRadius: 8, alignItems: 'center', justifyContent: 'center',
    ...theme.shadow.card,
  },
  envBody: { position: 'absolute', left: 0, right: 0, top: 40, bottom: 0, backgroundColor: '#f4b942', borderBottomLeftRadius: 8, borderBottomRightRadius: 8 },
  envFlap: {
    position: 'absolute', top: 0, left: 0, right: 0, height: 100,
    backgroundColor: theme.color.brand,
    borderTopLeftRadius: 8, borderTopRightRadius: 8,
    transform: [{ perspective: 800 }],
    // triangular effect via clip
    borderBottomWidth: 90,
    borderBottomColor: 'transparent',
    borderLeftWidth: 130,
    borderRightWidth: 130,
    borderLeftColor: theme.color.brand,
    borderRightColor: theme.color.brand,
  },
  wax: { position: 'absolute', width: 44, height: 44, borderRadius: 22, backgroundColor: theme.color.error, alignItems: 'center', justifyContent: 'center' },
  envHint: { marginTop: 16, fontWeight: '800', color: theme.color.onSurface },
  senderRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  senderName: { fontWeight: '900', fontSize: 14 },
  sentDate: { fontSize: 12, opacity: 0.7, marginTop: 2 },
  replyTag: { fontStyle: 'italic', fontSize: 12, opacity: 0.7, marginBottom: 6 },
  titleText: { fontSize: 26, fontWeight: '900', marginBottom: 8 },
  greeting: { fontSize: 16, marginBottom: 8, lineHeight: 24 },
  signature: { fontSize: 18, fontStyle: 'italic', fontWeight: '700', marginTop: 8 },
  bottomBar: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    padding: 16, paddingBottom: 24,
  },
  replyBtn: {
    backgroundColor: theme.color.brandPrimary,
    borderRadius: 999, paddingVertical: 16, alignItems: 'center',
    ...theme.shadow.fab,
  },
  replyBtnText: { color: '#fff', fontWeight: '900', fontSize: 16 },
});
