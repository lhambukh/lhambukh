import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { api, Connection, Letter, LetterBlock } from '@/src/api/client';
import { theme, PAPER_THEMES, paperFor, FONT_FAMILIES } from '@/src/theme';
import { useToast } from '@/src/components/Toast';

const TEXT_COLORS = ['#111827', '#3A86FF', '#06D6A0', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#FFFFFF'];
const HIGHLIGHT_COLORS = ['transparent', '#FFF9C4', '#E8F5E9', '#E3F2FD', '#FCE4EC', '#FFE0B2'];

function newTextBlock(order: number): LetterBlock {
  return {
    id: Math.random().toString(36).slice(2),
    block_type: 'text',
    block_order: order,
    text_content: '',
    font_family: 'Nunito',
    font_size: 16,
    text_color: '#111827',
    background_color: null,
    text_alignment: 'left',
    is_bold: false,
    is_italic: false,
    is_underlined: false,
    layout_type: 'text_only',
  };
}

function newImageBlock(order: number, dataUri: string): LetterBlock {
  return {
    id: Math.random().toString(36).slice(2),
    block_type: 'image',
    block_order: order,
    image_data: dataUri,
    image_caption: '',
    image_style: 'rounded',
    image_size: 'medium',
    layout_type: 'image_only',
  };
}

export default function Compose() {
  const params = useLocalSearchParams<{ draftId?: string; replyTo?: string }>();
  const router = useRouter();
  const toast = useToast();

  const [connections, setConnections] = useState<Connection[]>([]);
  const [recipientId, setRecipientId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [greeting, setGreeting] = useState('');
  const [closing, setClosing] = useState('');
  const [signature, setSignature] = useState('');
  const [paperTheme, setPaperTheme] = useState<string>('paperCream');
  const [blocks, setBlocks] = useState<LetterBlock[]>([newTextBlock(0)]);
  const [replyToLetterId, setReplyToLetterId] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string | null>((params.draftId as string) || null);

  const [busy, setBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [savedTag, setSavedTag] = useState<string>('');
  const autoSaveTimer = useRef<any>(null);

  // Load initial
  useEffect(() => {
    (async () => {
      try {
        const cs = await api.get<Connection[]>('/connections/mine');
        setConnections(cs);
        if (cs.length && !recipientId) setRecipientId(cs[0].other_user.id);
      } catch (e: any) {
        toast.show(e?.message || 'Failed to load', 'error');
      }

      if (params.draftId) {
        try {
          const l = await api.get<Letter>(`/letters/${params.draftId}`);
          setTitle(l.title);
          setGreeting(l.greeting || '');
          setClosing(l.closing_message || '');
          setSignature(l.signature || '');
          setPaperTheme(l.paper_theme || 'paperCream');
          setRecipientId(l.recipient_id);
          setBlocks(l.blocks.length ? l.blocks : [newTextBlock(0)]);
          setReplyToLetterId(l.reply_to_letter_id || null);
          setDraftId(l.id);
        } catch (e: any) {
          toast.show(e?.message || 'Failed to load draft', 'error');
        }
      } else if (params.replyTo) {
        try {
          const orig = await api.get<Letter>(`/letters/${params.replyTo}`);
          setRecipientId(orig.sender_id);
          setTitle(`Re: ${orig.title}`);
          setPaperTheme(orig.paper_theme || 'paperCream');
          setReplyToLetterId(orig.id);
        } catch { /* ignore */ }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-save
  const scheduleAutoSave = useCallback(() => {
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(async () => {
      if (!recipientId || !title.trim()) return;
      try {
        const payload = buildPayload('draft');
        if (draftId) {
          await api.put(`/letters/${draftId}`, {
            title: payload.title,
            greeting: payload.greeting,
            closing_message: payload.closing_message,
            signature: payload.signature,
            paper_theme: payload.paper_theme,
            blocks: payload.blocks,
          });
        } else {
          const created = await api.post<Letter>('/letters', payload);
          setDraftId(created.id);
        }
        setSavedTag(`Draft saved · ${new Date().toLocaleTimeString()}`);
      } catch { /* silent */ }
    }, 1500);
  }, [recipientId, title, greeting, closing, signature, paperTheme, blocks, draftId]);

  useEffect(() => { scheduleAutoSave(); return () => autoSaveTimer.current && clearTimeout(autoSaveTimer.current); }, [scheduleAutoSave]);

  const buildPayload = (status: 'draft' | 'sent') => ({
    recipient_id: recipientId,
    title: title.trim() || 'Untitled letter',
    greeting: greeting,
    closing_message: closing,
    signature,
    paper_theme: paperTheme,
    reply_to_letter_id: replyToLetterId,
    blocks: blocks.map((b, i) => ({ ...b, block_order: i })),
    status,
  });

  const updateBlock = (id: string, patch: Partial<LetterBlock>) => {
    setBlocks(prev => prev.map(b => (b.id === id ? { ...b, ...patch } : b)));
  };
  const removeBlock = (id: string) => setBlocks(prev => prev.filter(b => b.id !== id));
  const duplicateBlock = (id: string) => {
    setBlocks(prev => {
      const i = prev.findIndex(b => b.id === id);
      if (i < 0) return prev;
      const copy = { ...prev[i], id: Math.random().toString(36).slice(2) };
      return [...prev.slice(0, i + 1), copy, ...prev.slice(i + 1)];
    });
  };
  const moveBlock = (id: string, dir: -1 | 1) => {
    setBlocks(prev => {
      const i = prev.findIndex(b => b.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const arr = [...prev];
      [arr[i], arr[j]] = [arr[j], arr[i]];
      return arr;
    });
  };

  const addText = () => setBlocks(prev => [...prev, newTextBlock(prev.length)]);
  const addImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { toast.show('Photo permission denied 🙀', 'error'); return; }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: false,
      quality: 0.6,
      base64: true,
    });
    if (res.canceled) return;
    const asset = res.assets[0];
    if (!asset.base64) { toast.show('Cat could not read the photo', 'error'); return; }
    const size = asset.base64.length * 0.75;
    if (size > 5 * 1024 * 1024) { toast.show('Image too big (max 5MB)', 'error'); return; }
    const ext = asset.uri.split('.').pop()?.toLowerCase();
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    const dataUri = `data:${mime};base64,${asset.base64}`;
    setBlocks(prev => [...prev, newImageBlock(prev.length, dataUri)]);
  };

  const saveDraft = async () => {
    if (!recipientId) { toast.show('Pick a recipient', 'error'); return; }
    setBusy(true);
    try {
      const payload = buildPayload('draft');
      if (draftId) {
        await api.put(`/letters/${draftId}`, payload);
      } else {
        const c = await api.post<Letter>('/letters', payload);
        setDraftId(c.id);
      }
      toast.show('Draft saved 📝', 'success');
    } catch (e: any) {
      toast.show(e?.message || 'Failed to save', 'error');
    } finally { setBusy(false); }
  };

  const sendLetter = async () => {
    if (!recipientId) { toast.show('Pick a recipient', 'error'); return; }
    if (!title.trim()) { toast.show('Give your letter a title', 'error'); return; }
    const hasContent = blocks.some(b => (b.text_content && b.text_content.trim()) || b.image_data);
    if (!hasContent) { toast.show('Add some text or a photo first', 'error'); return; }
    setBusy(true);
    try {
      let id = draftId;
      if (id) {
        await api.put(`/letters/${id}`, buildPayload('draft'));
      } else {
        const c = await api.post<Letter>('/letters', buildPayload('draft'));
        id = c.id;
        setDraftId(id);
      }
      await api.post(`/letters/${id}/send`);
      toast.show('Your letter has been delivered! Meow!', 'success');
      router.replace('/(tabs)/sent');
    } catch (e: any) {
      toast.show(e?.message || 'Failed to send', 'error');
    } finally { setBusy(false); }
  };

  const discard = async () => {
    if (draftId) {
      try { await api.del(`/letters/${draftId}`); toast.show('Draft deleted', 'info'); } catch {}
    }
    router.back();
  };

  const paper = paperFor(paperTheme);
  const currentRecipient = connections.find(c => c.other_user.id === recipientId)?.other_user;
  const noConnections = connections.length === 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable testID="compose-back" onPress={() => router.back()} style={styles.topBtn}>
          <Text style={{ fontSize: 20 }}>‹</Text>
        </Pressable>
        <Text style={styles.topTitle}>{draftId ? 'Edit Letter' : 'New Letter'}</Text>
        <Pressable testID="compose-preview" onPress={() => setPreviewOpen(true)} style={styles.topBtn}>
          <Text style={{ fontSize: 16 }}>👁</Text>
        </Pressable>
      </View>

      {noConnections ? (
        <View style={styles.noConn}>
          <Text style={{ fontSize: 64 }}>🐾</Text>
          <Text style={styles.noConnTitle}>No connections yet</Text>
          <Text style={styles.noConnSub}>Share your invite code on the Profile tab to connect with a friend first.</Text>
          <Pressable style={styles.primaryBtn} onPress={() => router.replace('/(tabs)/profile')}>
            <Text style={styles.primaryBtnText}>Go to Profile</Text>
          </Pressable>
        </View>
      ) : (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ paddingBottom: 200 }} keyboardShouldPersistTaps="handled">
            <View style={[styles.paperSheet, { backgroundColor: paper.bg }]}>
              <View style={styles.metaBlock}>
                <Text style={styles.metaLabel}>To</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {connections.map(c => (
                    <Pressable
                      key={c.id}
                      testID={`recipient-${c.other_user.id}`}
                      onPress={() => setRecipientId(c.other_user.id)}
                      style={[styles.recipChip, recipientId === c.other_user.id && styles.recipChipActive]}
                    >
                      <Text style={{ fontSize: 14 }}>😺</Text>
                      <Text style={[styles.recipChipText, recipientId === c.other_user.id && { color: '#fff' }]}>
                        {c.other_user.display_name}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>

                <TextInput
                  testID="compose-title"
                  style={[styles.titleInput, { color: paper.text }]}
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Letter title"
                  placeholderTextColor={paper.text + '80'}
                />
                <TextInput
                  testID="compose-greeting"
                  style={[styles.greetingInput, { color: paper.text }]}
                  value={greeting}
                  onChangeText={setGreeting}
                  placeholder="Dear friend,"
                  placeholderTextColor={paper.text + '80'}
                />
              </View>

              {blocks.map((b, idx) => (
                <View key={b.id} style={styles.blockWrap}>
                  <BlockEditor
                    block={b}
                    paperText={paper.text}
                    onChange={(patch) => updateBlock(b.id!, patch)}
                  />
                  <View style={styles.blockToolbar}>
                    <Pressable onPress={() => moveBlock(b.id!, -1)} style={styles.blockTool}><Text>↑</Text></Pressable>
                    <Pressable onPress={() => moveBlock(b.id!, 1)} style={styles.blockTool}><Text>↓</Text></Pressable>
                    <Pressable onPress={() => duplicateBlock(b.id!)} style={styles.blockTool}><Text>⎘</Text></Pressable>
                    <Pressable testID={`delete-block-${idx}`} onPress={() => removeBlock(b.id!)} style={styles.blockTool}><Text>🗑</Text></Pressable>
                  </View>
                </View>
              ))}

              <View style={styles.metaBlock}>
                <TextInput
                  testID="compose-closing"
                  style={[styles.greetingInput, { color: paper.text }]}
                  value={closing}
                  onChangeText={setClosing}
                  placeholder="With love,"
                  placeholderTextColor={paper.text + '80'}
                />
                <TextInput
                  testID="compose-signature"
                  style={[styles.signInput, { color: paper.text }]}
                  value={signature}
                  onChangeText={setSignature}
                  placeholder="— Your name"
                  placeholderTextColor={paper.text + '80'}
                />
              </View>
            </View>

            {savedTag ? <Text style={styles.savedTag}>{savedTag}</Text> : null}
          </ScrollView>

          {/* Bottom toolbar */}
          <View style={styles.bottomBar}>
            <Pressable testID="add-text-btn" onPress={addText} style={styles.barBtn}>
              <Text style={styles.barBtnText}>📝 Text</Text>
            </Pressable>
            <Pressable testID="add-image-btn" onPress={addImage} style={styles.barBtn}>
              <Text style={styles.barBtnText}>🖼 Image</Text>
            </Pressable>
            <Pressable testID="paper-theme-btn" onPress={() => setThemeModalOpen(true)} style={styles.barBtn}>
              <Text style={styles.barBtnText}>{paper.emoji} Paper</Text>
            </Pressable>
            <Pressable testID="save-draft-btn" onPress={saveDraft} style={styles.barBtn}>
              <Text style={styles.barBtnText}>💾 Save</Text>
            </Pressable>
            <Pressable testID="send-letter-btn" onPress={sendLetter} style={[styles.barBtn, styles.sendBtn]}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={[styles.barBtnText, { color: '#fff' }]}>Send ✉️</Text>}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      )}

      {/* Paper theme modal */}
      <Modal visible={themeModalOpen} transparent animationType="slide" onRequestClose={() => setThemeModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Choose paper</Text>
            <View style={styles.paperGrid}>
              {PAPER_THEMES.map(p => (
                <Pressable
                  key={p.key}
                  testID={`paper-${p.key}`}
                  onPress={() => { setPaperTheme(p.key); setThemeModalOpen(false); }}
                  style={[styles.paperCard, { backgroundColor: p.bg }, paperTheme === p.key && styles.paperCardActive]}
                >
                  <Text style={{ fontSize: 28 }}>{p.emoji}</Text>
                  <Text style={{ color: p.text, fontWeight: '800' }}>{p.label}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable style={styles.modalClose} onPress={() => setThemeModalOpen(false)}>
              <Text style={{ color: theme.color.muted, fontWeight: '700' }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Preview modal */}
      <Modal visible={previewOpen} animationType="slide" onRequestClose={() => setPreviewOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: paper.bg }} edges={['top']}>
          <View style={styles.previewBar}>
            <Pressable testID="preview-close" onPress={() => setPreviewOpen(false)}><Text style={{ fontSize: 20 }}>✕</Text></Pressable>
            <Text style={styles.previewBarTitle}>Preview</Text>
            <View style={{ width: 24 }} />
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 120 }}>
            <Text style={[styles.pvTitle, { color: paper.text }]}>{title || '(untitled)'}</Text>
            {!!greeting && <Text style={[styles.pvGreeting, { color: paper.text }]}>{greeting}</Text>}
            {blocks.map((b, i) => <RenderBlock key={b.id || i} block={b} paperText={paper.text} />)}
            {!!closing && <Text style={[styles.pvGreeting, { color: paper.text, marginTop: 16 }]}>{closing}</Text>}
            {!!signature && <Text style={[styles.pvSig, { color: paper.text }]}>{signature}</Text>}
          </ScrollView>
          <View style={styles.previewActions}>
            <Pressable style={[styles.primaryBtn, { flex: 1 }]} onPress={() => setPreviewOpen(false)}>
              <Text style={styles.primaryBtnText}>Continue editing</Text>
            </Pressable>
            <Pressable testID="preview-send" style={[styles.primaryBtn, { flex: 1, backgroundColor: theme.color.brandSecondary }]} onPress={() => { setPreviewOpen(false); sendLetter(); }}>
              <Text style={styles.primaryBtnText}>Send ✉️</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

function BlockEditor({ block, onChange, paperText }: { block: LetterBlock; onChange: (p: Partial<LetterBlock>) => void; paperText: string }) {
  const [toolOpen, setToolOpen] = useState(false);

  if (block.block_type === 'image') {
    return (
      <View>
        {block.image_data ? (
          <Image
            source={{ uri: block.image_data }}
            style={[
              styles.blockImage,
              block.image_style === 'polaroid' && styles.polaroid,
              block.image_style === 'square' && { borderRadius: 4 },
              block.image_size === 'small' && { height: 140 },
              block.image_size === 'large' && { height: 280 },
            ]}
            resizeMode="cover"
          />
        ) : null}
        <TextInput
          value={block.image_caption}
          onChangeText={(t) => onChange({ image_caption: t })}
          placeholder="Caption (optional)"
          placeholderTextColor={paperText + '80'}
          style={[styles.captionInput, { color: paperText }]}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 4 }}>
          {(['rounded', 'square', 'polaroid'] as const).map(s => (
            <Pressable key={s} onPress={() => onChange({ image_style: s })} style={[styles.miniChip, block.image_style === s && styles.miniChipActive]}>
              <Text style={[styles.miniChipText, block.image_style === s && { color: '#fff' }]}>{s}</Text>
            </Pressable>
          ))}
          {(['small', 'medium', 'large'] as const).map(s => (
            <Pressable key={s} onPress={() => onChange({ image_size: s })} style={[styles.miniChip, block.image_size === s && styles.miniChipActive]}>
              <Text style={[styles.miniChipText, block.image_size === s && { color: '#fff' }]}>{s}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    );
  }

  return (
    <View>
      <TextInput
        multiline
        value={block.text_content}
        onChangeText={(t) => onChange({ text_content: t })}
        placeholder="Write here…"
        placeholderTextColor={paperText + '70'}
        style={[
          styles.textBlockInput,
          {
            color: block.text_color || paperText,
            fontSize: block.font_size || 16,
            fontWeight: block.is_bold ? '900' : '500',
            fontStyle: block.is_italic ? 'italic' : 'normal',
            textDecorationLine: block.is_underlined ? 'underline' : 'none',
            textAlign: (block.text_alignment as any) || 'left',
            backgroundColor: block.background_color && block.background_color !== 'transparent' ? block.background_color : 'transparent',
            fontFamily: Platform.OS === 'web' ? (block.font_family || undefined) : undefined,
          },
        ]}
      />
      <Pressable onPress={() => setToolOpen(!toolOpen)} style={styles.toolToggle}>
        <Text style={{ color: theme.color.muted, fontWeight: '700', fontSize: 12 }}>{toolOpen ? '▲ Hide format' : '▼ Show format'}</Text>
      </Pressable>
      {toolOpen && (
        <View style={styles.formatBox}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 4 }}>
            {FONT_FAMILIES.map(f => (
              <Pressable key={f} onPress={() => onChange({ font_family: f })} style={[styles.miniChip, block.font_family === f && styles.miniChipActive]}>
                <Text style={[styles.miniChipText, block.font_family === f && { color: '#fff' }]}>{f}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.formatRow}>
            <Pressable onPress={() => onChange({ is_bold: !block.is_bold })} style={[styles.formatBtn, block.is_bold && styles.formatBtnActive]}>
              <Text style={{ fontWeight: '900' }}>B</Text>
            </Pressable>
            <Pressable onPress={() => onChange({ is_italic: !block.is_italic })} style={[styles.formatBtn, block.is_italic && styles.formatBtnActive]}>
              <Text style={{ fontStyle: 'italic' }}>I</Text>
            </Pressable>
            <Pressable onPress={() => onChange({ is_underlined: !block.is_underlined })} style={[styles.formatBtn, block.is_underlined && styles.formatBtnActive]}>
              <Text style={{ textDecorationLine: 'underline' }}>U</Text>
            </Pressable>
            {(['left', 'center', 'right'] as const).map(a => (
              <Pressable key={a} onPress={() => onChange({ text_alignment: a })} style={[styles.formatBtn, block.text_alignment === a && styles.formatBtnActive]}>
                <Text>{a === 'left' ? '⇤' : a === 'center' ? '⇔' : '⇥'}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.formatRow}>
            {[12, 14, 16, 20, 24, 30].map(s => (
              <Pressable key={s} onPress={() => onChange({ font_size: s })} style={[styles.formatBtn, block.font_size === s && styles.formatBtnActive]}>
                <Text style={{ fontSize: 12 }}>{s}</Text>
              </Pressable>
            ))}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {TEXT_COLORS.map(c => (
              <Pressable key={c} onPress={() => onChange({ text_color: c })} style={[styles.colorSwatch, { backgroundColor: c }, block.text_color === c && styles.swatchActive]} />
            ))}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {HIGHLIGHT_COLORS.map(c => (
              <Pressable key={c} onPress={() => onChange({ background_color: c })} style={[styles.colorSwatch, { backgroundColor: c === 'transparent' ? '#fff' : c, borderWidth: c === 'transparent' ? 2 : 1, borderColor: c === 'transparent' ? theme.color.error : theme.color.border }, block.background_color === c && styles.swatchActive]}>
                {c === 'transparent' ? <Text style={{ fontSize: 10 }}>×</Text> : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

export function RenderBlock({ block, paperText }: { block: LetterBlock; paperText: string }) {
  const textEl = (
    <Text
      style={{
        color: block.text_color || paperText,
        fontSize: block.font_size || 16,
        fontWeight: block.is_bold ? '900' : '500',
        fontStyle: block.is_italic ? 'italic' : 'normal',
        textDecorationLine: block.is_underlined ? 'underline' : 'none',
        textAlign: (block.text_alignment as any) || 'left',
        backgroundColor: block.background_color && block.background_color !== 'transparent' ? block.background_color : 'transparent',
        lineHeight: (block.font_size || 16) * 1.5,
      }}
    >
      {block.text_content}
    </Text>
  );
  const imageEl = block.image_data ? (
    <View style={{ alignItems: 'center', marginVertical: 8 }}>
      <Image
        source={{ uri: block.image_data }}
        style={[
          styles.blockImage,
          block.image_style === 'polaroid' && styles.polaroid,
          block.image_style === 'square' && { borderRadius: 4 },
          block.image_size === 'small' && { height: 140 },
          block.image_size === 'large' && { height: 280 },
        ]}
        resizeMode="cover"
      />
      {!!block.image_caption && <Text style={{ color: paperText + 'CC', fontStyle: 'italic', marginTop: 4 }}>{block.image_caption}</Text>}
    </View>
  ) : null;

  if (block.block_type === 'image') return <View style={{ marginVertical: 8 }}>{imageEl}</View>;
  return <View style={{ marginVertical: 8 }}>{textEl}</View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.color.surface },
  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: theme.color.divider,
  },
  topBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.surfaceTertiary },
  topTitle: { fontWeight: '900', fontSize: 16 },
  paperSheet: { marginHorizontal: 16, marginTop: 12, borderRadius: 24, padding: 18, ...theme.shadow.card, minHeight: 400 },
  metaBlock: { gap: 8, marginBottom: 8 },
  metaLabel: { fontWeight: '800', color: theme.color.muted, fontSize: 12, textTransform: 'uppercase' },
  recipChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999,
    backgroundColor: '#fff', borderWidth: 1, borderColor: theme.color.border,
  },
  recipChipActive: { backgroundColor: theme.color.brandPrimary, borderColor: theme.color.brandPrimary },
  recipChipText: { fontWeight: '800' },
  titleInput: { fontSize: 22, fontWeight: '900', paddingVertical: 4 },
  greetingInput: { fontSize: 16, paddingVertical: 4 },
  signInput: { fontSize: 16, fontStyle: 'italic', paddingVertical: 4 },
  blockWrap: { marginVertical: 6 },
  blockToolbar: { flexDirection: 'row', gap: 6, marginTop: 4 },
  blockTool: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.7)', alignItems: 'center', justifyContent: 'center' },
  textBlockInput: { minHeight: 60, padding: 8, borderRadius: 8 },
  toolToggle: { paddingVertical: 4 },
  formatBox: { backgroundColor: 'rgba(255,255,255,0.85)', borderRadius: 12, padding: 8, gap: 6 },
  formatRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  formatBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#fff', borderWidth: 1, borderColor: theme.color.border, alignItems: 'center', justifyContent: 'center' },
  formatBtnActive: { backgroundColor: theme.color.brandPrimary, borderColor: theme.color.brandPrimary },
  colorSwatch: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  swatchActive: { borderWidth: 3, borderColor: theme.color.brandPrimary },
  miniChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: '#fff', borderWidth: 1, borderColor: theme.color.border, flexShrink: 0 },
  miniChipActive: { backgroundColor: theme.color.brandPrimary, borderColor: theme.color.brandPrimary },
  miniChipText: { fontSize: 12, fontWeight: '700' },
  blockImage: { width: '100%', height: 220, borderRadius: 16, backgroundColor: '#eee' },
  polaroid: { padding: 8, backgroundColor: '#fff', borderRadius: 4, borderWidth: 1, borderColor: '#e5e7eb' },
  captionInput: { padding: 6, fontStyle: 'italic' },
  savedTag: { textAlign: 'center', color: theme.color.muted, fontSize: 12, marginTop: 6, fontWeight: '700' },
  bottomBar: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    flexDirection: 'row', gap: 6, padding: 10,
    backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: theme.color.divider,
    paddingBottom: Platform.OS === 'ios' ? 24 : 12,
  },
  barBtn: { flex: 1, backgroundColor: theme.color.surfaceTertiary, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  barBtnText: { fontWeight: '800', fontSize: 12, color: theme.color.onSurface },
  sendBtn: { backgroundColor: theme.color.brandPrimary, ...theme.shadow.fab },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 12 },
  modalTitle: { fontSize: 18, fontWeight: '900', textAlign: 'center' },
  modalClose: { paddingVertical: 12, alignItems: 'center' },
  paperGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  paperCard: { width: 90, height: 90, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: 3, borderColor: 'transparent' },
  paperCardActive: { borderColor: theme.color.brandPrimary },
  noConn: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  noConnTitle: { fontSize: 20, fontWeight: '900' },
  noConnSub: { color: theme.color.muted, textAlign: 'center' },
  primaryBtn: {
    backgroundColor: theme.color.brandPrimary,
    borderRadius: 999,
    paddingVertical: 14, paddingHorizontal: 24,
    alignItems: 'center', ...theme.shadow.fab,
  },
  primaryBtnText: { color: '#fff', fontWeight: '800' },
  previewBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12 },
  previewBarTitle: { fontWeight: '900', fontSize: 16 },
  pvTitle: { fontSize: 24, fontWeight: '900', marginBottom: 8 },
  pvGreeting: { fontSize: 16, marginBottom: 6 },
  pvSig: { fontSize: 18, fontStyle: 'italic', marginTop: 6, fontWeight: '700' },
  previewActions: { flexDirection: 'row', gap: 10, padding: 16 },
});
