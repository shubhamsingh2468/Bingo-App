import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/src/constants/theme';
import { signInAsSuperAdmin } from '@/src/services/api';

export default function AdminLoginScreen() {
  const router = useRouter();
  const [accessKey, setAccessKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const signIn = async () => {
    setLoading(true);
    setError('');
    try {
      await signInAsSuperAdmin(accessKey);
      router.replace('/admin');
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Unable to sign in as super admin.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>← BACK</Text>
        </Pressable>
        <View style={styles.panel}>
          <Text style={styles.eyebrow}>GOOD BINGO · SUPER ADMIN</Text>
          <Text style={styles.title}>Super admin sign-in</Text>
          <Text style={styles.subtitle}>Enter the backend-configured super admin access key.</Text>
          <TextInput
            accessibilityLabel="Super admin access key"
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setAccessKey}
            onSubmitEditing={signIn}
            placeholder="Super admin access key"
            placeholderTextColor={colors.slate400}
            returnKeyType="go"
            secureTextEntry
            style={styles.input}
            value={accessKey}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable disabled={loading || !accessKey} onPress={() => void signIn()} style={[styles.button, (loading || !accessKey) && styles.buttonDisabled]}>
            <Text style={styles.buttonText}>{loading ? 'SIGNING IN…' : 'OPEN CONTROL PANEL'}</Text>
          </Pressable>
          <Text style={styles.note}>Access is verified by the backend. Keep the key private and configure it only on the server.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0A1220' },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 22, paddingVertical: 28 },
  backButton: { alignSelf: 'flex-start', paddingVertical: 12, paddingHorizontal: 4 },
  backText: { color: '#A8B6C7', fontSize: 11, fontWeight: '900' },
  panel: { backgroundColor: '#111E2E', borderRadius: 12, borderWidth: 1, borderColor: '#26374B', padding: 20 },
  eyebrow: { color: '#4C9AFF', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#E8EEF5', fontSize: 24, fontWeight: '900', marginTop: 10 },
  subtitle: { color: '#94A5B8', fontSize: 12, lineHeight: 18, marginTop: 6 },
  input: { borderWidth: 1, borderColor: '#26374B', backgroundColor: '#0D1826', borderRadius: 7, paddingHorizontal: 13, paddingVertical: 12, marginTop: 20, color: '#E8EEF5', fontSize: 14 },
  error: { color: '#F07878', fontSize: 11, fontWeight: '700', marginTop: 10 },
  button: { backgroundColor: '#245A9B', borderRadius: 7, paddingVertical: 14, alignItems: 'center', marginTop: 15 },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: colors.white, fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  note: { color: '#94A5B8', fontSize: 10, lineHeight: 15, marginTop: 15 },
});
