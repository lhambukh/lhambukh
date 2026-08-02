import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { api, Letter } from '@/src/api/client';
import { CatAvatar } from '@/src/components/CatAvatar';
import { theme, paperFor } from '@/src/theme';
import { useToast } from '@/src/components/Toast';

type Filter = 'all' | 'unread' | 'received' | 'drafts';

function previewText(l: Letter): string {
  const t = l.blocks.find(b => b.text_content && b.text_content.trim());
  if (t?.text_content) return t.text_content.replace(/\s+/g, ' ').slice(0, 90);
  const g = (l.greeting || '').trim();
  if (g) return g.slice(0, 90);
  return 'A cat sent you a letter!';
}

function timeAgo(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso).getTime();
  const s = Math.max(1, Math.floor((Date.now() - d) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

export default function Inbox() {
  const router = useRouter();
  const toast = useToast();
  const [received, setReceived] = useState<Letter[]>([]);
  const [drafts, setDrafts] = useState<Letter[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [inbox, dr] = await Promise.all([
        api.get<Letter[]>('/letters/inbox'),
        api.get<Letter[]>('/letters/drafts'),
      ]);
      setReceived(inbox);
      setDrafts(dr);
    } catch (e: any) {
      toast.show(e?.message || 'Failed to load inbox', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const items = useMemo(() => {
    if (filter === 'drafts') return drafts;
    if (filter === 'unread') return received.filter(l => !l.read_at);
    return received;
  }, [filter, received, drafts]);

  const unreadCount = received.filter(l => !l.read_at).length;

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const openItem = (l: Letter) => {
    if (l.status === 'draft') {
      router.push({ pathname: '/letters/compose', params: { draftId: l.id } });
    } else {
      router.push({ pathname: '/letters/[id]', params: { id: l.id } });
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.hello}>Your Mailbox 📮</Text>
          <Text style={styles.sub}>
            {unreadCount > 0
              ? `${unreadCount} unread letter${unreadCount > 1 ? 's' : ''} waiting~`
              : 'All caught up! Meow 😺'}
          </Text>
        </View>
        <Pressable
          testID="inbox-compose-fab"
          style={styles.fab}
          onPress={() => router.push('/letters/compose')}
        >
          <Text style={{ fontSize: 22 }}>✍️</Text>
        </Pressable>
      </View>

      <View style={styles.chipsRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsContent}
        >
          {(['all', 'unread', 'received', 'drafts'] as Filter[]).map(f => (
            <Pressable
              key={f}
              testID={`inbox-chip-${f}`}
              onPress={() => setFilter(f)}
              style={[styles.chip, filter === f && styles.chipActive]}
            >
              <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>
                {f === 'all' ? 'All' : f === 'unread' ? `Unread ${unreadCount ? `(${unreadCount})` : ''}` : f === 'received' ? 'Received' : `Drafts ${drafts.length ? `(${drafts.length})` : ''}`}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={items}
        keyExtractor={l => l.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 12 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.color.brandPrimary} />}
        ListEmptyComponent={
          !loading ? (
            <View style={styles.empty}>
              <Text style={styles.emptyEmoji}>🐈</Text>
              <Text style={styles.emptyTitle}>
                {filter === 'drafts' ? 'No drafts yet' : 'No letters yet! Meow~'}
              </Text>
              <Text style={styles.emptySub}>
                {filter === 'drafts'
                  ? 'Start writing to save a draft.'
                  : 'This little cat is still waiting by the mailbox.'}
              </Text>
              <Pressable
                testID="empty-compose-btn"
                onPress={() => router.push('/letters/compose')}
                style={styles.emptyBtn}
              >
                <Text style={styles.emptyBtnText}>✍️  Write a letter</Text>
              </Pressable>
            </View>
          ) : null
        }
        renderItem={({ item, index }) => {
          const isDraft = item.status === 'draft';
          const other = isDraft ? item.recipient : item.sender;
          const p = paperFor(item.paper_theme);
          return (
            <Animated.View entering={FadeInDown.delay(index * 40).duration(280)}>
              <Pressable
                testID={`letter-card-${item.id}`}
                onPress={() => openItem(item)}
                style={[styles.card, { borderLeftColor: p.bg }]}
              >
                <View style={styles.cardHeader}>
                  <CatAvatar avatarKey={other?.avatar_key} size={44} />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.cardName} numberOfLines={1}>
                      {isDraft ? `To: ${other?.display_name || 'Unknown'}` : other?.display_name || 'Unknown'}
                    </Text>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {item.title || '(untitled)'}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.timeText}>
                      {timeAgo(isDraft ? item.updated_at : item.sent_at)}
                    </Text>
                    {!isDraft && !item.read_at ? <View style={styles.unreadDot} /> : null}
                    {isDraft ? <View style={styles.draftBadge}><Text style={styles.draftBadgeText}>DRAFT</Text></View> : null}
                  </View>
                </View>
                <Text style={styles.preview} numberOfLines={2}>{previewText(item)}</Text>
                <View style={styles.paperTag}>
                  <Text style={{ fontSize: 12 }}>{p.emoji}</Text>
                  <Text style={styles.paperTagText}>{p.label} paper</Text>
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
  header: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  hello: { fontSize: 26, fontWeight: '900', color: theme.color.onSurface },
  sub: { color: theme.color.muted, marginTop: 2, fontWeight: '600' },
  fab: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.color.brandPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadow.fab,
  },
  chipsRow: { height: 56, justifyContent: 'center' },
  chipsContent: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  chip: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: theme.color.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  chipActive: {
    backgroundColor: theme.color.brandPrimary,
    borderColor: theme.color.brandPrimary,
  },
  chipText: { fontWeight: '700', color: theme.color.onSurface },
  chipTextActive: { color: '#fff' },
  card: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 14,
    borderLeftWidth: 6,
    ...theme.shadow.card,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  cardName: { fontWeight: '800', color: theme.color.onSurface, fontSize: 15 },
  cardTitle: { color: theme.color.onSurfaceTertiary, fontSize: 14, fontWeight: '600', marginTop: 2 },
  preview: { marginTop: 10, color: theme.color.muted, fontSize: 13, lineHeight: 18 },
  timeText: { color: theme.color.muted, fontSize: 12, fontWeight: '700' },
  unreadDot: {
    marginTop: 6,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: theme.color.brandPrimary,
  },
  draftBadge: {
    marginTop: 6,
    backgroundColor: theme.color.warning,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  draftBadgeText: { color: '#fff', fontSize: 10, fontWeight: '900' },
  paperTag: {
    marginTop: 10,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.color.surfaceTertiary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  paperTagText: { fontSize: 11, color: theme.color.muted, fontWeight: '700' },
  empty: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 24 },
  emptyEmoji: { fontSize: 72, marginBottom: 8 },
  emptyTitle: { fontSize: 20, fontWeight: '800', color: theme.color.onSurface },
  emptySub: { color: theme.color.muted, textAlign: 'center', marginTop: 6 },
  emptyBtn: {
    marginTop: 20,
    backgroundColor: theme.color.brandPrimary,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 999,
    ...theme.shadow.fab,
  },
  emptyBtnText: { color: '#fff', fontWeight: '800' },
});
