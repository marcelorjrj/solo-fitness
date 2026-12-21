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

export default function App() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);

  // Estados de formulário de autenticação
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [systemMsg, setSystemMsg] = useState<string | null>(null);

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
      const msg = e instanceof Error ? e.message : 'Não foi possível enviar o e-mail de redefinição.';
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
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={styles.scroll}>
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
            </View>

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
  toastText: { color: '#00E5FF', fontSize: 12, fontWeight: 'bold', textAlign: 'center' },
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
  subtitleText: { color: '#94A3B8', fontSize: 13, marginBottom: 14, lineHeight: 18 },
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
