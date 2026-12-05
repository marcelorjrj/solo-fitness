import React, { useState, useEffect, useRef } from 'react';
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
  signInWithPhoneNumber,
  RecaptchaVerifier,
  User,
  ConfirmationResult,
} from 'firebase/auth';
import { auth, googleProvider } from './src/firebaseConfig';
import { SoloRpgScreen } from './src/screens/SoloRpgScreen';

export default function App() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);

  // Estados de formulário de autenticação
  const [authMode, setAuthMode] = useState<'email' | 'phone'>('email');
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('+55');
  const [smsCode, setSmsCode] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [systemMsg, setSystemMsg] = useState<string | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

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
        setSystemMsg('Cadastro criado! Sua ficha do Sistema foi iniciada.');
      } else {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Falha na autenticação por e-mail.';
      setSystemMsg(msg);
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
        setSystemMsg('No Expo nativo, configure expo-auth-session para login Google.');
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Falha ao entrar com Google.';
      setSystemMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendSms = async () => {
    setSystemMsg(null);
    if (Platform.OS !== 'web') {
      setSystemMsg('Login por telefone via RecaptchaVerifier funciona na versão Web.');
      return;
    }

    setSubmitting(true);
    try {
      if (!recaptchaRef.current) {
        recaptchaRef.current = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible',
        });
      }
      const result = await signInWithPhoneNumber(auth, phone.trim(), recaptchaRef.current);
      setConfirmation(result);
      setSystemMsg('Código SMS enviado! Digite o código recebido.');
    } catch (e: unknown) {
      const msg = e instanceof Error
        ? e.message
        : 'Erro ao enviar SMS. Verifique o formato +55DDDNUMERO.';
      setSystemMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifySms = async () => {
    if (!confirmation) return;
    setSystemMsg(null);
    setSubmitting(true);
    try {
      await confirmation.confirm(smsCode.trim());
      setConfirmation(null);
      setSmsCode('');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Código SMS inválido.';
      setSystemMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!authReady) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerBox}>
          <Text style={styles.systemAlert}>[ CONECTANDO AO SISTEMA... ]</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (user) {
    return <SoloRpgScreen />;
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#050B14" />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        bounces={false}
      >
        {systemMsg && (
          <TouchableOpacity style={styles.toastBox} onPress={() => setSystemMsg(null)}>
            <Text style={styles.toastText}>[SISTEMA] {systemMsg}</Text>
          </TouchableOpacity>
        )}

        <View style={styles.systemBox}>
          <Text style={styles.systemAlert}>[ AUTENTICAÇÃO DO JOGADOR ]</Text>
          <Text style={styles.subtitleText}>
            Entre ou cadastre-se para salvar treino, dieta, XP, itens e ranking na sua conta.
          </Text>

          <View style={styles.modeTabs}>
            <TouchableOpacity
              style={[styles.modeTab, authMode === 'email' && styles.modeTabActive]}
              onPress={() => setAuthMode('email')}
            >
              <Text style={styles.modeTabText}>E-mail e Senha</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modeTab, authMode === 'phone' && styles.modeTabActive]}
              onPress={() => setAuthMode('phone')}
            >
              <Text style={styles.modeTabText}>Número (SMS)</Text>
            </TouchableOpacity>
          </View>

          {authMode === 'email' ? (
            <View style={styles.formGap}>
              <TextInput
                style={styles.input}
                placeholder="seu@email.com"
                placeholderTextColor="#64748B"
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                onChangeText={setEmail}
              />
              <TextInput
                style={styles.input}
                placeholder="Senha (mín. 6 caracteres)"
                placeholderTextColor="#64748B"
                secureTextEntry
                value={password}
                onChangeText={setPassword}
              />
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleEmailAuth}
                disabled={submitting}
              >
                <Text style={styles.primaryBtnText}>
                  {submitting
                    ? 'AGUARDE...'
                    : isRegister
                      ? 'CRIAR CADASTRO'
                      : 'ENTRAR'}
                </Text>
              </TouchableOpacity>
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
            </View>
          ) : (
            <View style={styles.formGap}>
              <TextInput
                style={styles.input}
                placeholder="+5521999999999"
                placeholderTextColor="#64748B"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
              />
              {!confirmation ? (
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={handleSendSms}
                  disabled={submitting}
                >
                  <Text style={styles.primaryBtnText}>
                    {submitting ? 'ENVIANDO...' : 'ENVIAR CÓDIGO SMS'}
                  </Text>
                </TouchableOpacity>
              ) : (
                <>
                  <TextInput
                    style={styles.input}
                    placeholder="Código de 6 dígitos"
                    placeholderTextColor="#64748B"
                    keyboardType="number-pad"
                    value={smsCode}
                    onChangeText={setSmsCode}
                  />
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={handleVerifySms}
                    disabled={submitting}
                  >
                    <Text style={styles.primaryBtnText}>
                      {submitting ? 'VERIFICANDO...' : 'CONFIRMAR CÓDIGO'}
                    </Text>
                  </TouchableOpacity>
                </>
              )}
              {Platform.OS === 'web' && <View nativeID="recaptcha-container" />}
            </View>
          )}

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.googleBtn}
            onPress={handleGoogleLogin}
            disabled={submitting}
          >
            <Text style={styles.googleBtnText}>CONTINUAR COM GOOGLE</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    backgroundColor: '#050B14',
  },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  scroll: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    padding: Platform.OS === 'web' ? 32 : 16,
    paddingBottom: Platform.OS === 'web' ? 48 : 24,
    gap: 16,
  },
  toastBox: {
    width: '100%',
    maxWidth: 500,
    backgroundColor: 'rgba(0, 229, 255, 0.15)',
    borderWidth: 1,
    borderColor: '#00E5FF',
    borderRadius: 6,
    padding: 10,
  },
  toastText: { color: '#00E5FF', fontSize: 12, fontWeight: 'bold', textAlign: 'center' },
  systemBox: {
    width: '100%',
    maxWidth: 500,
    backgroundColor: 'rgba(10, 25, 47, 0.92)',
    borderWidth: 1.5,
    borderColor: '#00E5FF',
    borderRadius: 8,
    padding: Platform.OS === 'web' ? 24 : 16,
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
  subtitleText: { color: '#94A3B8', fontSize: 13, marginBottom: 14, lineHeight: 18 },
  modeTabs: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(0, 229, 255, 0.3)',
    borderRadius: 6,
    alignItems: 'center',
  },
  modeTabActive: {
    backgroundColor: 'rgba(0, 229, 255, 0.18)',
    borderColor: '#00E5FF',
  },
  modeTabText: { color: '#E2E8F0', fontSize: 12, fontWeight: 'bold' },
  formGap: { gap: 10 },
  input: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: 'rgba(0, 229, 255, 0.35)',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 14,
  },
  primaryBtn: {
    backgroundColor: '#00E5FF',
    paddingVertical: 12,
    borderRadius: 6,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: '#050B14', fontWeight: '900', fontSize: 13, letterSpacing: 1 },
  linkText: { color: '#38BDF8', fontSize: 12, textAlign: 'center', marginTop: 6 },
  divider: {
    height: 1,
    backgroundColor: 'rgba(0, 229, 255, 0.2)',
    marginVertical: 14,
  },
  googleBtn: {
    borderWidth: 1,
    borderColor: '#00E5FF',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingVertical: 12,
    borderRadius: 6,
    alignItems: 'center',
  },
  googleBtnText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 13, letterSpacing: 0.8 },
});
