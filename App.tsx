import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  StatusBar,
  Platform,
} from 'react-native';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
  User,
} from 'firebase/auth';
import { auth, googleProvider } from './src/firebaseConfig';
import { SoloRpgScreen } from './src/screens/SoloRpgScreen';
import { PrivacyModal } from './src/components/PrivacyModal';

function traduzirErroAuth(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  if (
    code.includes('invalid-credential') ||
    code.includes('wrong-password') ||
    code.includes('user-not-found')
  )
    return 'E-mail ou senha errados. Confira e tente de novo.';
  if (code.includes('email-already-in-use'))
    return 'Esse e-mail já tem conta. Toque em Fazer login.';
  if (code.includes('weak-password'))
    return 'Senha muito curta: use pelo menos 6 caracteres.';
  if (code.includes('invalid-email'))
    return 'Esse e-mail parece errado. Confira a digitação.';
  if (code.includes('network'))
    return 'Sem internet. Confira a conexão e tente de novo.';
  if (code.includes('popup-closed') || code.includes('cancelled-popup'))
    return 'Login com Google cancelado.';
  if (code.includes('too-many-requests'))
    return 'Muitas tentativas. Espere um pouco e tente de novo.';
  return 'Algo deu errado. Tente de novo.';
}

export default function App() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);

  // Estados de formulário de autenticação
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [systemMsg, setSystemMsg] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const handleEmailAuth = async () => {
    setSystemMsg(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password.trim()) {
      setSystemMsg('Preencha e-mail e senha.');
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        setSystemMsg('Conta criada! Bem-vindo ao Solo Fitness.');
      } else {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      }
    } catch (e: unknown) {
      setSystemMsg(traduzirErroAuth(e));
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setSystemMsg(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setSystemMsg('Digite seu e-mail acima e toque em "Esqueci minha senha".');
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setSystemMsg('Enviamos um link para redefinir sua senha. Confira seu e-mail (e o spam).');
    } catch (e: unknown) {
      setSystemMsg(traduzirErroAuth(e));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setSystemMsg(null);
    setSubmitting(true);
    try {
      if (Platform.OS === 'web') {
        await signInWithPopup(auth, googleProvider);
      } else {
        setSystemMsg('Entrar com Google só funciona na versão web por enquanto. Use e-mail e senha.');
      }
    } catch (e: unknown) {
      setSystemMsg(traduzirErroAuth(e));
    } finally {
      setSubmitting(false);
    }
  };

  if (!authReady) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerBox}>
          <Text style={styles.systemAlert}>Carregando…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (user) {
    return <SoloRpgScreen />;
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={styles.scroll}>
        {systemMsg && (
          <TouchableOpacity style={styles.toastBox} onPress={() => setSystemMsg(null)}>
            <Text style={styles.toastText}>{systemMsg}</Text>
          </TouchableOpacity>
        )}

        <View style={styles.systemBox}>
          <Text style={styles.title}>SOLO FITNESS</Text>
          <Text style={styles.subtitleText}>
            Entre para treinar, ganhar XP e subir de nível.
          </Text>

          <TouchableOpacity
            style={styles.googleBtn}
            onPress={handleGoogleLogin}
            disabled={submitting}
          >
            <Text style={styles.googleBtnText}>Entrar com Google</Text>
          </TouchableOpacity>

          <View style={styles.dividerRow}>
            <View style={styles.divider} />
            <Text style={styles.dividerText}>ou com e-mail e senha</Text>
            <View style={styles.divider} />
          </View>

          <View style={styles.formGap}>
            <Text style={styles.fieldLabel}>Seu e-mail</Text>
            <TextInput
              style={styles.input}
              placeholder="seu@email.com"
              placeholderTextColor="#64748B"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              value={email}
              onChangeText={setEmail}
            />
            <Text style={styles.fieldLabel}>Sua senha</Text>
            <TextInput
              style={styles.input}
              placeholder="Senha (pelo menos 6 caracteres)"
              placeholderTextColor="#64748B"
              secureTextEntry={!showPassword}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              value={password}
              onChangeText={setPassword}
            />
            <TouchableOpacity onPress={() => setShowPassword((value) => !value)}>
              <Text style={styles.linkText}>
                {showPassword ? '🙈 Ocultar senha' : '👁 Mostrar senha'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleEmailAuth}
              disabled={submitting}
            >
              <Text style={styles.primaryBtnText}>
                {submitting
                  ? 'Aguarde…'
                  : isRegister
                    ? 'Criar minha conta'
                    : 'Entrar'}
              </Text>
            </TouchableOpacity>
            {!isRegister && (
              <TouchableOpacity onPress={handleForgotPassword} disabled={submitting}>
                <Text style={styles.linkText}>Esqueci minha senha</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => {
                setSystemMsg(null);
                setIsRegister((prev) => !prev);
              }}
            >
              <Text style={styles.linkText}>
                {isRegister
                  ? 'Já tem conta? Fazer login'
                  : 'Não tem conta? Cadastrar agora'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.privacyLink}
              onPress={() => setShowPrivacy(true)}
              accessibilityRole="button"
              accessibilityLabel="Abrir privacidade e termos"
            >
              <Text style={styles.privacyLinkText}>🔒 Privacidade e termos</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
      <PrivacyModal visible={showPrivacy} onClose={() => setShowPrivacy(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#050B14',
    maxWidth: Platform.OS === 'web' ? 500 : '100%',
    width: '100%',
    alignSelf: 'center',
  },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  scroll: { padding: 16, gap: 16 },
  toastBox: {
    backgroundColor: 'rgba(0, 229, 255, 0.15)',
    borderWidth: 1,
    borderColor: '#00E5FF',
    borderRadius: 6,
    padding: 10,
  },
  toastText: { color: '#00E5FF', fontSize: 14, fontWeight: 'bold', textAlign: 'center', lineHeight: 19 },
  systemBox: {
    backgroundColor: 'rgba(10, 25, 47, 0.92)',
    borderWidth: 1.5,
    borderColor: '#00E5FF',
    borderRadius: 8,
    padding: 16,
    shadowColor: '#00E5FF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 6,
  },
  systemAlert: {
    color: '#00E5FF',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 2,
    textAlign: 'center',
  },
  title: {
    color: '#00E5FF',
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 1,
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitleText: {
    color: '#CBD5E1',
    fontSize: 15,
    marginBottom: 16,
    lineHeight: 20,
    textAlign: 'center',
  },
  fieldLabel: { color: '#E2E8F0', fontSize: 14, fontWeight: '700', marginTop: 4 },
  formGap: { gap: 10 },
  input: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: 'rgba(0, 229, 255, 0.35)',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 13,
    color: '#FFFFFF',
    fontSize: 16,
  },
  primaryBtn: {
    backgroundColor: '#00E5FF',
    minHeight: 52,
    justifyContent: 'center',
    paddingVertical: 15,
    borderRadius: 6,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: '#050B14', fontWeight: '900', fontSize: 16 },
  linkText: { color: '#38BDF8', fontSize: 15, fontWeight: '700', textAlign: 'center', marginTop: 6, paddingVertical: 13 },
  privacyLink: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  privacyLinkText: { color: '#7DD3FC', fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 16 },
  divider: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(0, 229, 255, 0.2)',
  },
  dividerText: { color: '#94A3B8', fontSize: 13 },
  googleBtn: {
    borderWidth: 1,
    borderColor: '#00E5FF',
    backgroundColor: '#FFFFFF',
    minHeight: 52,
    justifyContent: 'center',
    paddingVertical: 15,
    borderRadius: 6,
    alignItems: 'center',
  },
  googleBtnText: { color: '#111827', fontWeight: '900', fontSize: 16 },
});
