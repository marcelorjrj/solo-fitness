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
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithPhoneNumber,
  RecaptchaVerifier,
  signOut,
  User,
  ConfirmationResult,
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, googleProvider, db } from './src/firebaseConfig';

interface Quest {
  id: string;
  title: string;
  target: string;
  xp: number;
  stat: 'FOR' | 'VIT' | 'AGI';
  completed: boolean;
}

interface PlayerSave {
  level: number;
  xp: number;
  stats: { FOR: number; VIT: number; AGI: number; INT: number };
  hp: number;
  mp: number;
  quests: Quest[];
  lastDate: string;
}

const DEFAULT_QUESTS: Quest[] = [
  { id: '1', title: 'Treino de Força (Peito/Tríceps)', target: '45 min', xp: 50, stat: 'FOR', completed: false },
  { id: '2', title: 'Cardio / Caminhada Rápida', target: '5 km', xp: 40, stat: 'AGI', completed: false },
  { id: '3', title: 'Ingestão Hídrica', target: '3.0 Litros', xp: 20, stat: 'VIT', completed: false },
  { id: '4', title: 'Bater Meta de Proteína', target: '160g', xp: 30, stat: 'VIT', completed: false },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Estados de formulário de autenticação
  const [authMode, setAuthMode] = useState<'email' | 'phone'>('email');
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('+55');
  const [smsCode, setSmsCode] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  // Estados do jogo (salvos por user.uid)
  const [level, setLevel] = useState(1);
  const [xp, setXp] = useState(0);
  const [stats, setStats] = useState({ FOR: 10, VIT: 10, AGI: 10, INT: 10 });
  const [hp, setHp] = useState(65);
  const [mp, setMp] = useState(50);
  const [quests, setQuests] = useState<Quest[]>(DEFAULT_QUESTS);
  const [systemMsg, setSystemMsg] = useState<string | null>(null);
  const [dataLoaded, setDataLoaded] = useState(false);

  const todayStr = new Date().toISOString().split('T')[0];

  // Observa sessão do usuário logado
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (!currentUser) {
        setDataLoaded(false);
      }
    });
    return unsub;
  }, []);

  // Carrega dados específicos da conta logada (Firestore + fallback AsyncStorage por uid)
  useEffect(() => {
    if (!user) return;

    const loadUserData = async () => {
      setDataLoaded(false);
      const localKey = `@solo_fitness_user_${user.uid}`;
      const userDocRef = doc(db, 'users', user.uid);

      const applySave = (rawData: Partial<PlayerSave>) => {
        setLevel(rawData.level ?? 1);
        setXp(rawData.xp ?? 0);
        setStats(rawData.stats ?? { FOR: 10, VIT: 10, AGI: 10, INT: 10 });

        if (rawData.lastDate && rawData.lastDate !== todayStr) {
          setQuests(DEFAULT_QUESTS);
          setHp(20);
          setMp(20);
          setSystemMsg('NOVO DIA: Missões Diárias reiniciadas para sua conta.');
        } else {
          setQuests(rawData.quests ?? DEFAULT_QUESTS);
          setHp(rawData.hp ?? 65);
          setMp(rawData.mp ?? 50);
        }
      };

      try {
        const snap = await getDoc(userDocRef);
        if (snap.exists()) {
          const cloudData = snap.data() as PlayerSave;
          applySave(cloudData);
          await AsyncStorage.setItem(localKey, JSON.stringify(cloudData));
        } else {
          const cached = await AsyncStorage.getItem(localKey);
          if (cached) {
            applySave(JSON.parse(cached));
          } else {
            const initialSave: PlayerSave = {
              level: 1,
              xp: 0,
              stats: { FOR: 10, VIT: 10, AGI: 10, INT: 10 },
              hp: 65,
              mp: 50,
              quests: DEFAULT_QUESTS,
              lastDate: todayStr,
            };
            await setDoc(userDocRef, initialSave);
            await AsyncStorage.setItem(localKey, JSON.stringify(initialSave));
          }
        }
      } catch (err) {
        const cached = await AsyncStorage.getItem(localKey);
        if (cached) applySave(JSON.parse(cached));
        setSystemMsg('Modo offline local ativo: alterações serão sincronizadas ao conectar.');
      } finally {
        setDataLoaded(true);
      }
    };

    loadUserData();
  }, [user, todayStr]);

  // Salva alterações no cache local por UID e no Firestore
  useEffect(() => {
    if (!user || !dataLoaded) return;

    const payload: PlayerSave = {
      level,
      xp,
      stats,
      hp,
      mp,
      quests,
      lastDate: todayStr,
    };

    const persist = async () => {
      try {
        await AsyncStorage.setItem(`@solo_fitness_user_${user.uid}`, JSON.stringify(payload));
        await setDoc(doc(db, 'users', user.uid), payload, { merge: true });
      } catch (err) {
        console.error('Erro ao salvar progresso do usuário:', err);
      }
    };

    persist();
  }, [user, dataLoaded, level, xp, stats, hp, mp, quests, todayStr]);

  // Handlers de autenticação
  const handleEmailAuth = async () => {
    setSystemMsg(null);
    try {
      if (!email.trim() || !password.trim()) {
        setSystemMsg('Preencha e-mail e senha.');
        return;
      }
      if (isRegister) {
        await createUserWithEmailAndPassword(auth, email.trim(), password);
        setSystemMsg('Cadastro criado! Sua ficha do Sistema foi iniciada.');
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (e: any) {
      setSystemMsg(e?.message || 'Falha na autenticação por e-mail.');
    }
  };

  const handleGoogleLogin = async () => {
    setSystemMsg(null);
    try {
      if (Platform.OS === 'web') {
        await signInWithPopup(auth, googleProvider);
      } else {
        setSystemMsg('No Expo nativo, configure expo-auth-session para login Google.');
      }
    } catch (e: any) {
      setSystemMsg(e?.message || 'Falha ao entrar com Google.');
    }
  };

  const handleSendSms = async () => {
    setSystemMsg(null);
    try {
      if (Platform.OS !== 'web') {
        setSystemMsg('Login por telefone via RecaptchaVerifier funciona na versão Web.');
        return;
      }
      if (!recaptchaRef.current) {
        recaptchaRef.current = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible',
        });
      }
      const result = await signInWithPhoneNumber(auth, phone.trim(), recaptchaRef.current);
      setConfirmation(result);
      setSystemMsg('Código SMS enviado! Digite o código recebido.');
    } catch (e: any) {
      setSystemMsg(e?.message || 'Erro ao enviar SMS. Verifique o formato +55DDDNUMERO.');
    }
  };

  const handleVerifySms = async () => {
    if (!confirmation) return;
    setSystemMsg(null);
    try {
      await confirmation.confirm(smsCode.trim());
      setConfirmation(null);
      setSmsCode('');
    } catch (e: any) {
      setSystemMsg(e?.message || 'Código SMS inválido.');
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setLevel(1);
    setXp(0);
    setStats({ FOR: 10, VIT: 10, AGI: 10, INT: 10 });
    setHp(65);
    setMp(50);
    setQuests(DEFAULT_QUESTS);
  };

  const xpToNextLevel = level * 100;

  const getRank = (lvl: number) => {
    if (lvl >= 50) return 'S';
    if (lvl >= 35) return 'A';
    if (lvl >= 20) return 'B';
    if (lvl >= 10) return 'C';
    if (lvl >= 5) return 'D';
    return 'E';
  };

  const toggleQuest = (id: string) => {
    setQuests((prev) =>
      prev.map((q) => {
        if (q.id !== id || q.completed) return q;

        const newXp = xp + q.xp;
        if (newXp >= xpToNextLevel) {
          setLevel((l) => l + 1);
          setXp(newXp - xpToNextLevel);
          setSystemMsg(`LEVEL UP! Você alcançou o Nível ${level + 1}.`);
        } else {
          setXp(newXp);
          setSystemMsg(`Missão concluída: +${q.xp} XP e +1 ${q.stat}`);
        }

        setStats((s) => ({ ...s, [q.stat]: s[q.stat] + 1 }));
        if (q.stat === 'VIT') {
          setHp((h) => Math.min(100, h + 15));
          setMp((m) => Math.min(100, m + 20));
        }

        return { ...q, completed: true };
      })
    );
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

  // Tela de Cadastro / Login quando não autenticado
  if (!user) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor="#050B14" />
        <ScrollView contentContainerStyle={styles.scroll}>
          {systemMsg && (
            <TouchableOpacity style={styles.toastBox} onPress={() => setSystemMsg(null)}>
              <Text style={styles.toastText}>[SISTEMA] {systemMsg}</Text>
            </TouchableOpacity>
          )}

          <View style={styles.systemBox}>
            <Text style={styles.systemAlert}>[ AUTENTICAÇÃO DO JOGADOR ]</Text>
            <Text style={styles.subtitleText}>
              Entre ou cadastre-se para salvar treino, dieta, XP e rank na sua conta.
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
                <TouchableOpacity style={styles.primaryBtn} onPress={handleEmailAuth}>
                  <Text style={styles.primaryBtnText}>
                    {isRegister ? 'CRIAR CADASTRO' : 'ENTRAR'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setIsRegister((prev) => !prev)}>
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
                  <TouchableOpacity style={styles.primaryBtn} onPress={handleSendSms}>
                    <Text style={styles.primaryBtnText}>ENVIAR CÓDIGO SMS</Text>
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
                    <TouchableOpacity style={styles.primaryBtn} onPress={handleVerifySms}>
                      <Text style={styles.primaryBtnText}>CONFIRMAR CÓDIGO</Text>
                    </TouchableOpacity>
                  </>
                )}
                {Platform.OS === 'web' && <View nativeID="recaptcha-container" />}
              </View>
            )}

            <View style={styles.divider} />

            <TouchableOpacity style={styles.googleBtn} onPress={handleGoogleLogin}>
              <Text style={styles.googleBtnText}>CONTINUAR COM GOOGLE</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // Tela principal do Sistema vinculada ao usuário logado
  const displayLabel = user.displayName || user.email || user.phoneNumber || 'CAÇADOR';

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#050B14" />
      <ScrollView contentContainerStyle={styles.scroll}>
        {systemMsg && (
          <TouchableOpacity style={styles.toastBox} onPress={() => setSystemMsg(null)}>
            <Text style={styles.toastText}>[SISTEMA] {systemMsg}</Text>
          </TouchableOpacity>
        )}

        <View style={styles.systemBox}>
          <View style={styles.topBar}>
            <Text style={styles.systemAlert}>[ JANELA DE STATUS ]</Text>
            <TouchableOpacity onPress={handleLogout}>
              <Text style={styles.logoutText}>Sair</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.headerRow}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={styles.label}>JOGADOR</Text>
              <Text style={styles.playerName} numberOfLines={1}>
                {displayLabel}
              </Text>
              <Text style={styles.jobText}>CLASSE: Iniciante da Forja</Text>
            </View>
            <View style={styles.rankBadge}>
              <Text style={styles.rankLabel}>RANK</Text>
              <Text style={styles.rankValue}>{getRank(level)}</Text>
            </View>
          </View>

          <View style={styles.levelRow}>
            <Text style={styles.levelText}>NV. {level}</Text>
            <Text style={styles.xpText}>
              XP: {xp} / {xpToNextLevel}
            </Text>
          </View>
          <View style={styles.barBg}>
            <View style={[styles.barFillCyan, { width: `${Math.min(100, (xp / xpToNextLevel) * 100)}%` }]} />
          </View>

          <View style={styles.vitalsContainer}>
            <View style={styles.vitalItem}>
              <Text style={styles.vitalLabel}>HP (DIETA/PROT): {hp}%</Text>
              <View style={styles.barBg}>
                <View style={[styles.barFillHp, { width: `${hp}%` }]} />
              </View>
            </View>
            <View style={styles.vitalItem}>
              <Text style={styles.vitalLabel}>MP (ÁGUA/CARBO): {mp}%</Text>
              <View style={styles.barBg}>
                <View style={[styles.barFillMp, { width: `${mp}%` }]} />
              </View>
            </View>
          </View>

          <View style={styles.statsGrid}>
            <Text style={styles.statItem}>FOR: {stats.FOR}</Text>
            <Text style={styles.statItem}>AGI: {stats.AGI}</Text>
            <Text style={styles.statItem}>VIT: {stats.VIT}</Text>
            <Text style={styles.statItem}>INT: {stats.INT}</Text>
          </View>
        </View>

        <View style={styles.systemBox}>
          <Text style={styles.sectionTitle}>MISSÃO DIÁRIA</Text>
          <Text style={styles.warningText}>
            Progresso salvo automaticamente na conta ativa.
          </Text>

          {quests.map((quest) => (
            <TouchableOpacity
              key={quest.id}
              style={[styles.questRow, quest.completed && styles.questCompleted]}
              onPress={() => toggleQuest(quest.id)}
              activeOpacity={0.7}
            >
              <View style={styles.questInfo}>
                <Text style={[styles.questTitle, quest.completed && styles.textStrike]}>
                  {quest.title}
                </Text>
                <Text style={styles.questMeta}>
                  Meta: {quest.target} • +{quest.xp} XP (+1 {quest.stat})
                </Text>
              </View>
              <View style={[styles.checkbox, quest.completed && styles.checkboxChecked]}>
                <Text style={styles.checkText}>{quest.completed ? '✓' : ''}</Text>
              </View>
            </TouchableOpacity>
          ))}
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
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  systemAlert: {
    color: '#00E5FF',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 2,
    textAlign: 'center',
  },
  logoutText: { color: '#F87171', fontSize: 12, fontWeight: 'bold' },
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
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { color: '#64748B', fontSize: 11, letterSpacing: 1.5 },
  playerName: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', letterSpacing: 0.8 },
  jobText: { color: '#38BDF8', fontSize: 13, marginTop: 2 },
  rankBadge: {
    borderWidth: 1,
    borderColor: '#00E5FF',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 6,
    alignItems: 'center',
    backgroundColor: 'rgba(0, 229, 255, 0.1)',
  },
  rankLabel: { color: '#00E5FF', fontSize: 10, fontWeight: 'bold' },
  rankValue: { color: '#FFFFFF', fontSize: 24, fontWeight: '900' },
  levelRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16, marginBottom: 6 },
  levelText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 16 },
  xpText: { color: '#00E5FF', fontSize: 13 },
  barBg: { height: 8, backgroundColor: '#0F172A', borderRadius: 4, overflow: 'hidden' },
  barFillCyan: { height: '100%', backgroundColor: '#00E5FF' },
  barFillHp: { height: '100%', backgroundColor: '#EF4444' },
  barFillMp: { height: '100%', backgroundColor: '#3B82F6' },
  vitalsContainer: { flexDirection: 'row', gap: 12, marginTop: 14 },
  vitalItem: { flex: 1 },
  vitalLabel: { color: '#CBD5E1', fontSize: 11, fontWeight: 'bold', marginBottom: 4 },
  statsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0, 229, 255, 0.25)',
  },
  statItem: { color: '#E2E8F0', fontWeight: 'bold', fontSize: 14, letterSpacing: 1 },
  sectionTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: 'bold', letterSpacing: 1 },
  warningText: { color: '#38BDF8', fontSize: 12, marginTop: 4, marginBottom: 14 },
  questRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(0, 229, 255, 0.3)',
    borderRadius: 6,
    marginBottom: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
  },
  questCompleted: { borderColor: '#10B981', opacity: 0.65 },
  questInfo: { flex: 1, paddingRight: 10 },
  questTitle: { color: '#F8FAFC', fontSize: 14, fontWeight: '600' },
  textStrike: { textDecorationLine: 'line-through', color: '#94A3B8' },
  questMeta: { color: '#38BDF8', fontSize: 12, marginTop: 3 },
  checkbox: {
    width: 26,
    height: 26,
    borderWidth: 1.5,
    borderColor: '#00E5FF',
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: '#10B981', borderColor: '#10B981' },
  checkText: { color: '#050B14', fontWeight: 'bold', fontSize: 16 },
});
