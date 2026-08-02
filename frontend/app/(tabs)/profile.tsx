import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { api, Connection, Invitation } from '@/src/api/client';
import { CatAvatar } from '@/src/components/CatAvatar';
import { useAuth } from '@/src/auth/AuthProvider';
import { useToast } from '@/src/components/Toast';
import { theme, CAT_AVATARS } from '@/src/theme';

export default function Profile() {
  const { user, logout, setUser } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [connections, setConnections] = useState<Connection[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [avatarModal, setAvatarModal] = useState(false);
  const [nameModal, setNameModal] = useState(false);
  const [codeModal, setCodeModal] = useState(false);
  const [pwModal, setPwModal] = useState(false);
  const [nameInput, setNameInput] = useState(user?.display_name || '');
  const [codeInput, setCodeInput] = useState('');
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');

  const load = useCallback(async () => {
    try {
      const [c, i] = await Promise.all([
        api.get<Connection[]>('/connections/mine'),
        api.get<Invitation[]>('/invitations/mine'),
      ]);
      setConnections(c);
      setInvitations(i);
    } catch (e: any) {
      toast.show(e?.message || 'Failed to load profile', 'error');
    }
  }, [toast]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const activeInvite = invitations.find(i => i.status === 'pending');

  const genInvite = async () => {
    try {
      const inv = await api.post<Invitation>('/invitations');
      toast.show(`Invite code created: ${inv.invitation_code}`, 'success');
      load();
    } catch (e: any) {
      toast.show(e?.message || 'Failed', 'error');
    }
  };

  const copyCode = async () => {
    if (!activeInvite) return;
    await Clipboard.setStringAsync(activeInvite.invitation_code);
    toast.show('Code copied to clipboard 📋', 'success');
  };

  const copyLink = async () => {
    if (!activeInvite) return;
    const url = `${process.env.EXPO_PUBLIC_BACKEND_URL}/invite/${activeInvite.invitation_code}`;
    await Clipboard.setStringAsync(url);
    toast.show('Invite link copied 🔗', 'success');
  };

  const cancelInvite = async () => {
    if (!activeInvite) return;
    try {
      await api.del(`/invitations/${activeInvite.id}`);
      toast.show('Invitation cancelled', 'info');
      load();
    } catch (e: any) {
      toast.show(e?.message || 'Failed', 'error');
    }
  };

  const acceptCode = async () => {
    if (!codeInput.trim()) return;
    try {
      await api.post('/invitations/accept', { invitation_code: codeInput.trim() });
      toast.show('Connected! 🐾', 'success');
      setCodeModal(false);
      setCodeInput('');
      load();
    } catch (e: any) {
      toast.show(e?.message || 'Failed to accept', 'error');
    }
  };

  const saveName = async () => {
    try {
      const u = await api.put('/auth/me', { display_name: nameInput });
      setUser(u);
      toast.show('Name updated 😻', 'success');
      setNameModal(false);
    } catch (e: any) {
      toast.show(e?.message || 'Failed', 'error');
    }
  };

  const chooseAvatar = async (key: string) => {
    try {
      const u = await api.put('/auth/me', { avatar_key: key });
      setUser(u);
      setAvatarModal(false);
      toast.show('Avatar updated!', 'success');
    } catch (e: any) {
      toast.show(e?.message || 'Failed', 'error');
    }
  };

  const changePw = async () => {
    if (newPw.length < 6) { toast.show('Password must be 6+ chars', 'error'); return; }
    try {
      await api.post('/auth/change-password', { current_password: curPw, new_password: newPw });
      toast.show('Password updated 🔒', 'success');
      setPwModal(false);
      setCurPw(''); setNewPw('');
    } catch (e: any) {
      toast.show(e?.message || 'Failed', 'error');
    }
  };

  const doLogout = async () => {
    await logout();
    router.replace('/login');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        <LinearGradient colors={[theme.color.brand, theme.color.brandSecondary]} style={styles.banner}>
          <Pressable testID="profile-avatar-btn" onPress={() => setAvatarModal(true)} style={styles.avatarLift}>
            <CatAvatar avatarKey={user?.avatar_key} size={96} />
            <View style={styles.editBadge}><Text>✏️</Text></View>
          </Pressable>
          <Text style={styles.name}>{user?.display_name}</Text>
          <Text style={styles.email}>{user?.email}</Text>
        </LinearGradient>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Connected friend</Text>
          {connections.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={{ fontSize: 40 }}>🐾</Text>
              <Text style={styles.emptyTitle}>No connections yet</Text>
              <Text style={styles.emptySub}>Share your invite code or enter a friend's code.</Text>
            </View>
          ) : (
            connections.map(c => (
              <View key={c.id} style={styles.row}>
                <CatAvatar avatarKey={c.other_user.avatar_key} size={48} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.rowTitle}>{c.other_user.display_name}</Text>
                  <Text style={styles.rowSub}>{c.other_user.email}</Text>
                </View>
                <View style={styles.pill}><Text style={styles.pillText}>Connected</Text></View>
              </View>
            ))
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Invite a friend</Text>
          {activeInvite ? (
            <View style={styles.inviteCard}>
              <Text style={styles.inviteCodeLabel}>Your invite code</Text>
              <Text testID="invite-code-display" style={styles.inviteCode}>{activeInvite.invitation_code}</Text>
              <View style={styles.inviteBtns}>
                <Pressable testID="copy-code-btn" style={styles.smallBtn} onPress={copyCode}>
                  <Text style={styles.smallBtnText}>📋 Copy code</Text>
                </Pressable>
                <Pressable testID="copy-link-btn" style={[styles.smallBtn, { backgroundColor: theme.color.brandSecondary }]} onPress={copyLink}>
                  <Text style={styles.smallBtnText}>🔗 Copy link</Text>
                </Pressable>
              </View>
              <Pressable testID="cancel-invite-btn" onPress={cancelInvite}>
                <Text style={styles.cancelText}>Cancel invitation</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable testID="generate-invite-btn" style={styles.primaryBtn} onPress={genInvite}>
              <Text style={styles.primaryBtnText}>✨ Generate invitation code</Text>
            </Pressable>
          )}
          <Pressable testID="enter-code-btn" style={styles.secondaryBtn} onPress={() => setCodeModal(true)}>
            <Text style={styles.secondaryBtnText}>Enter a friend's code</Text>
          </Pressable>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account</Text>
          <Pressable testID="edit-name-btn" style={styles.settingRow} onPress={() => { setNameInput(user?.display_name || ''); setNameModal(true); }}>
            <Text style={styles.settingText}>Change display name</Text>
            <Text>›</Text>
          </Pressable>
          <Pressable testID="change-password-btn" style={styles.settingRow} onPress={() => setPwModal(true)}>
            <Text style={styles.settingText}>Change password</Text>
            <Text>›</Text>
          </Pressable>
          <Pressable testID="logout-btn" style={[styles.settingRow, { borderTopWidth: 0 }]} onPress={doLogout}>
            <Text style={[styles.settingText, { color: theme.color.error }]}>Log out</Text>
            <Text>›</Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Avatar modal */}
      <Modal visible={avatarModal} transparent animationType="slide" onRequestClose={() => setAvatarModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Choose a cat avatar</Text>
            <View style={styles.avatarGrid}>
              {CAT_AVATARS.map(a => (
                <Pressable key={a.key} testID={`avatar-choice-${a.key}`} onPress={() => chooseAvatar(a.key)}>
                  <CatAvatar avatarKey={a.key} size={64} />
                </Pressable>
              ))}
            </View>
            <Pressable style={styles.modalClose} onPress={() => setAvatarModal(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Name modal */}
      <Modal visible={nameModal} transparent animationType="fade" onRequestClose={() => setNameModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Change display name</Text>
            <TextInput testID="name-input" style={styles.input} value={nameInput} onChangeText={setNameInput} />
            <Pressable testID="save-name-btn" style={styles.primaryBtn} onPress={saveName}>
              <Text style={styles.primaryBtnText}>Save</Text>
            </Pressable>
            <Pressable style={styles.modalClose} onPress={() => setNameModal(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Code modal */}
      <Modal visible={codeModal} transparent animationType="fade" onRequestClose={() => setCodeModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Enter invitation code</Text>
            <TextInput
              testID="invite-code-input"
              style={styles.input}
              value={codeInput}
              onChangeText={t => setCodeInput(t.toUpperCase())}
              autoCapitalize="characters"
              placeholder="ABCD1234"
              placeholderTextColor="#94a3b8"
            />
            <Pressable testID="accept-code-btn" style={styles.primaryBtn} onPress={acceptCode}>
              <Text style={styles.primaryBtnText}>Connect</Text>
            </Pressable>
            <Pressable style={styles.modalClose} onPress={() => setCodeModal(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Password modal */}
      <Modal visible={pwModal} transparent animationType="fade" onRequestClose={() => setPwModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Change password</Text>
            <TextInput testID="current-pw-input" style={styles.input} secureTextEntry placeholder="Current password" placeholderTextColor="#94a3b8" value={curPw} onChangeText={setCurPw} />
            <TextInput testID="new-pw-input" style={styles.input} secureTextEntry placeholder="New password" placeholderTextColor="#94a3b8" value={newPw} onChangeText={setNewPw} />
            <Pressable testID="save-pw-btn" style={styles.primaryBtn} onPress={changePw}>
              <Text style={styles.primaryBtnText}>Update</Text>
            </Pressable>
            <Pressable style={styles.modalClose} onPress={() => setPwModal(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.color.surface },
  banner: {
    paddingTop: 20,
    paddingBottom: 32,
    alignItems: 'center',
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  avatarLift: { position: 'relative' },
  editBadge: {
    position: 'absolute', bottom: 0, right: 0,
    backgroundColor: '#fff', borderRadius: 16, padding: 6,
    ...theme.shadow.card,
  },
  name: { fontSize: 22, fontWeight: '900', marginTop: 12, color: '#111827' },
  email: { color: '#111827', opacity: 0.75, marginTop: 2, fontWeight: '600' },
  section: { padding: 16, gap: 10 },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: theme.color.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  row: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    ...theme.shadow.card,
  },
  rowTitle: { fontWeight: '800', color: theme.color.onSurface },
  rowSub: { color: theme.color.muted, fontSize: 12, marginTop: 2 },
  pill: { backgroundColor: theme.color.brandSecondary, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999 },
  pillText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  emptyCard: { backgroundColor: '#fff', borderRadius: 20, padding: 24, alignItems: 'center', ...theme.shadow.card },
  emptyTitle: { fontWeight: '800', marginTop: 6, color: theme.color.onSurface },
  emptySub: { color: theme.color.muted, marginTop: 2, textAlign: 'center' },
  inviteCard: { backgroundColor: '#fff', borderRadius: 20, padding: 16, ...theme.shadow.card },
  inviteCodeLabel: { color: theme.color.muted, fontWeight: '700', fontSize: 12 },
  inviteCode: { fontSize: 32, fontWeight: '900', letterSpacing: 4, textAlign: 'center', marginVertical: 8, color: theme.color.brandPrimary },
  inviteBtns: { flexDirection: 'row', gap: 8, marginTop: 8 },
  smallBtn: { flex: 1, backgroundColor: theme.color.brandPrimary, paddingVertical: 12, borderRadius: 999, alignItems: 'center' },
  smallBtnText: { color: '#fff', fontWeight: '800' },
  cancelText: { color: theme.color.error, textAlign: 'center', marginTop: 12, fontWeight: '700' },
  primaryBtn: {
    backgroundColor: theme.color.brandPrimary,
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
    ...theme.shadow.fab,
  },
  primaryBtnText: { color: '#fff', fontWeight: '800' },
  secondaryBtn: {
    backgroundColor: '#fff', borderRadius: 999, paddingVertical: 14, alignItems: 'center',
    borderWidth: 2, borderColor: theme.color.brandPrimary, marginTop: 8,
  },
  secondaryBtnText: { color: theme.color.brandPrimary, fontWeight: '800' },
  settingRow: {
    backgroundColor: '#fff',
    paddingHorizontal: 16, paddingVertical: 16,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    borderTopWidth: 1, borderTopColor: theme.color.divider,
  },
  settingText: { fontWeight: '700', color: theme.color.onSurface },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 12 },
  modalTitle: { fontSize: 18, fontWeight: '900', textAlign: 'center' },
  modalClose: { paddingVertical: 12, alignItems: 'center' },
  modalCloseText: { color: theme.color.muted, fontWeight: '700' },
  avatarGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14 },
  input: { backgroundColor: theme.color.surfaceTertiary, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, color: theme.color.onSurface },
});
