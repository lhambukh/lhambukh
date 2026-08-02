import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { api, Letter } from '@/src/api/client';
import { CatAvatar } from '@/src/components/CatAvatar';
import { theme, paperFor } from '@/src/theme';
import { useToast } from '@/src/components/Toast';

export default function Sent() {
  const [items, setItems] = useState<Letter[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const router = useRouter();
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      const data = await api.get<Letter[]>('/letters/sent');
      setItems(data);
    } catch (e: any) {
      toast.show(e?.message || 'Failed to load', 'error');
    } finally {
      setRefreshing(false);
    }
  }, [toast]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Sent 💌</Text>
        <Text style={styles.sub}>Letters flying to your friend</Text>
      </View>
      <FlatList
        data={items}
        keyExtractor={l => l.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 12 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={{ fontSize: 64 }}>📭</Text>
            <Text style={styles.emptyTitle}>Nothing sent yet</Text>
            <Text style={styles.emptySub}>Write your first letter!</Text>
          </View>
        }
        renderItem={({ item, index }) => {
          const p = paperFor(item.paper_theme);
          return (
            <Animated.View entering={FadeInDown.delay(index * 40).duration(280)}>
              <Pressable
                testID={`sent-card-${item.id}`}
                onPress={() => router.push({ pathname: '/letters/[id]', params: { id: item.id } })}
                style={[styles.card, { borderLeftColor: p.bg }]}
              >
                <CatAvatar avatarKey={item.recipient?.avatar_key} size={44} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.name}>To: {item.recipient?.display_name || 'Unknown'}</Text>
                  <Text style={styles.title2} numberOfLines={1}>{item.title}</Text>
                  <Text style={styles.meta}>
                    {item.sent_at ? new Date(item.sent_at).toLocaleDateString() : ''} · {item.read_at ? '✓ Read' : 'Delivered'}
                  </Text>
                </View>
              </Pressable>
            </Animated.View>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.color.surface },
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 4 },
  title: { fontSize: 26, fontWeight: '900', color: theme.color.onSurface },
  sub: { color: theme.color.muted, marginTop: 2, fontWeight: '600' },
  card: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 14,
    borderLeftWidth: 6,
    flexDirection: 'row',
    alignItems: 'center',
    ...theme.shadow.card,
  },
  name: { fontWeight: '800', color: theme.color.onSurface },
  title2: { color: theme.color.onSurfaceTertiary, fontWeight: '600', marginTop: 2 },
  meta: { color: theme.color.muted, fontSize: 12, marginTop: 4 },
  empty: { alignItems: 'center', paddingTop: 60 },
  emptyTitle: { fontSize: 20, fontWeight: '800', marginTop: 8, color: theme.color.onSurface },
  emptySub: { color: theme.color.muted, marginTop: 4 },
});
