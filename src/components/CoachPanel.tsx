import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Exercise, ExerciseContext, ExerciseEquipment, filterExercises } from "../services/exerciseCatalog";
import { GuildMembership, loadGuildMembership } from "../services/guildService";
import { ExerciseExecution, GuildHunter, loadCoachEnabled, loadGuildHunters, loadGuildReviews, loadHunterPrescriptions, PrescriptionExecution, PrescribedExercise, PrescribedWorkout, saveCoachEnabled, savePrescriptionExecution, savePrescribedWorkout } from "../services/prescribedWorkout";

interface Props { uid: string; displayName: string; }
type ContextFilter = ExerciseContext;
type EquipmentFilter = ExerciseEquipment | "qualquer";
const CONTEXTS: Array<{ value: ContextFilter; label: string }> = [{ value: "todos", label: "Todos" }, { value: "superior", label: "Superior" }, { value: "inferior", label: "Inferior" }, { value: "cardio", label: "Cardio" }, { value: "mobilidade", label: "Mobilidade" }, { value: "core", label: "Core" }];
const EQUIPMENT: Array<{ value: EquipmentFilter; label: string }> = [{ value: "qualquer", label: "Qualquer" }, { value: "peso_corporal", label: "Corporal" }, { value: "halteres", label: "Halteres" }, { value: "barra_anilhas", label: "Barra" }, { value: "elastico", label: "Elástico" }, { value: "polia_maquina", label: "Máquina" }, { value: "rua_pista", label: "Rua/pista" }];

function makeExecution(workout: PrescribedWorkout, previous: PrescriptionExecution | null, uid: string): PrescriptionExecution {
  const now = Date.now();
  return previous ?? { prescriptionId: workout.id, hunterUid: uid, coachUid: workout.coachUid, guildId: workout.guildId, status: "in_progress", startedAt: now, updatedAt: now, completedAt: null, exercises: workout.exercises.map((item) => ({ exerciseId: item.exercise.id, completedSets: [], repsDone: 0, durationDoneSeconds: 0, loadDone: item.load, note: "" })) };
}

export function CoachPanel({ uid, displayName }: Props) {
  const [membership, setMembership] = useState<GuildMembership | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [hunters, setHunters] = useState<GuildHunter[]>([]);
  const [prescriptions, setPrescriptions] = useState<Array<{ workout: PrescribedWorkout; execution: PrescriptionExecution | null }>>([]);
  const [reviews, setReviews] = useState<PrescriptionExecution[]>([]);
  const [selectedHunter, setSelectedHunter] = useState<GuildHunter | null>(null);
  const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(null);
  const [draftExercises, setDraftExercises] = useState<PrescribedExercise[]>([]);
  const [title, setTitle] = useState("");
  const [objective, setObjective] = useState("");
  const [sets, setSets] = useState("3");
  const [reps, setReps] = useState("10");
  const [duration, setDuration] = useState("");
  const [load, setLoad] = useState("");
  const [techNote, setTechNote] = useState("");
  const [context, setContext] = useState<ContextFilter>("todos");
  const [equipment, setEquipment] = useState<EquipmentFilter>("qualquer");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const availableExercises = useMemo(() => filterExercises({ nivel: 50, contexto: context, equipamento: equipment }), [context, equipment]);

  const refresh = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [guild, role] = await Promise.all([loadGuildMembership(uid), loadCoachEnabled(uid)]);
      setMembership(guild); setEnabled(role);
      if (guild) {
        const members = await loadGuildHunters(guild.guildId);
        setHunters(members.length ? members : [{ uid, name: displayName, level: 1, rankTitle: "Rank E", guildId: guild.guildId }]);
        if (role) setReviews(await loadGuildReviews(guild.guildId, uid));
      } else {
        setHunters([]); setReviews([]);
      }
      const assigned = await loadHunterPrescriptions(uid);
      setPrescriptions(assigned);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar as séries e a guilda.");
    } finally { setLoading(false); }
  }, [displayName, uid]);

  useEffect(() => { void refresh(); }, [refresh]);

  const toggleCoach = async () => {
    if (!membership) { setError("Vincule-se a uma guilda na aba Guilda antes de ativar a visão de Professor."); return; }
    setSaving(true); setError(null); setNotice(null);
    try { await saveCoachEnabled(uid, !enabled); setEnabled(!enabled); setNotice(!enabled ? `Visão de Professor ativada para ${membership.guildNome}.` : "Visão de Professor desativada."); }
    catch (saveError) { setError(saveError instanceof Error ? saveError.message : "Não foi possível alterar o papel de Professor."); }
    finally { setSaving(false); }
  };

  const addExercise = () => {
    if (!selectedExercise) { setError("Escolha um exercício do catálogo antes de adicionar."); return; }
    const count = Number(sets); const repCount = Number(reps); const durationCount = Number(duration);
    if (!Number.isInteger(count) || count < 1 || count > 20 || (!duration && (!Number.isInteger(repCount) || repCount < 1)) || (duration && (!Number.isFinite(durationCount) || durationCount < 1))) { setError("Informe séries válidas e repetições ou tempo em segundos."); return; }
    setDraftExercises((current) => [...current.filter((item) => item.exercise.id !== selectedExercise.id), { exercise: selectedExercise, sets: count, reps: duration ? 0 : repCount, durationSeconds: duration ? durationCount : 0, load: load.trim(), coachingNote: techNote.trim() }]);
    setSelectedExercise(null); setLoad(""); setTechNote(""); setDuration(""); setNotice("Exercício adicionado à série."); setError(null);
  };

  const sendPrescription = async () => {
    if (!enabled || !membership) { setError("Ative a visão de Professor e vincule uma guilda para prescrever."); return; }
    if (!selectedHunter) { setError("Selecione um Caçador da sua guilda."); return; }
    if (!title.trim() || draftExercises.length === 0) { setError("Informe o título e adicione ao menos um exercício."); return; }
    setSaving(true); setError(null); setNotice(null);
    try {
      const workout: PrescribedWorkout = { id: `prescription-${uid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, hunterUid: selectedHunter.uid, hunterName: selectedHunter.name, coachUid: uid, coachName: displayName, guildId: membership.guildId, guildName: membership.guildNome, title: title.trim(), objective: objective.trim(), exercises: draftExercises, status: "assigned", createdAt: Date.now() };
      await savePrescribedWorkout(workout);
      setTitle(""); setObjective(""); setDraftExercises([]); setNotice(`Série enviada para ${selectedHunter.name}. Ela aparecerá na conta do Caçador.`);
      await refresh();
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : "Falha ao enviar a série."); }
    finally { setSaving(false); }
  };

  const updateExecution = async (workout: PrescribedWorkout, oldExecution: PrescriptionExecution | null, edit: (current: PrescriptionExecution) => PrescriptionExecution) => {
    setSaving(true); setError(null);
    try {
      const current = makeExecution(workout, oldExecution, uid);
      const updated = { ...edit(current), updatedAt: Date.now() };
      await savePrescriptionExecution(updated);
      setPrescriptions((items) => items.map((item) => item.workout.id === workout.id ? { ...item, execution: updated } : item));
      setNotice(updated.status === "pending_review" ? "Execução concluída e enviada para avaliação do Professor. Nenhuma recompensa foi aplicada nesta etapa." : "Execução salva.");
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : "Não foi possível salvar a execução."); }
    finally { setSaving(false); }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator color="#22D3EE" /><Text style={styles.muted}>Carregando visão de Professor e séries…</Text></View>;

  return <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
    <View style={styles.header}><View><Text style={styles.kicker}>ETAPA 6 • ORIENTAÇÃO</Text><Text style={styles.title}>Professor & séries</Text></View><TouchableOpacity style={styles.secondaryButton} onPress={() => void refresh()} disabled={saving}><Text style={styles.buttonText}>Atualizar</Text></TouchableOpacity></View>
    <Text style={styles.subtitle}>Prescrições e execuções usam apenas documentos que o próprio usuário pode gravar. A lista da guilda e as séries são publicadas na coleção regionalRanking, legível pelas regras atuais.</Text>
    <View style={styles.card}><Text style={styles.cardTitle}>PAPEL E VÍNCULO</Text><Text style={styles.body}>{membership ? `${membership.guildNome} • ${membership.guildRegiao}` : "Sem guilda vinculada."}</Text><TouchableOpacity style={[styles.primaryButton, (!membership || saving) && styles.disabled]} onPress={() => void toggleCoach()} disabled={!membership || saving}><Text style={styles.primaryText}>{saving ? "SALVANDO…" : enabled ? "DESATIVAR VISÃO DE PROFESSOR" : "ATIVAR VISÃO DE PROFESSOR"}</Text></TouchableOpacity><Text style={styles.muted}>Caçadores sem vínculo publicado podem não aparecer; permissões atuais não permitem ler perfis privados de terceiros.</Text></View>

    {enabled && membership && <>
      <View style={styles.card}><Text style={styles.cardTitle}>CAÇADORES DA GUILDA • {hunters.length}</Text>{hunters.length ? hunters.map((hunter) => <TouchableOpacity key={hunter.uid} style={[styles.hunterRow, selectedHunter?.uid === hunter.uid && styles.selected]} onPress={() => setSelectedHunter(hunter)}><Text style={styles.body}>{hunter.name} • {hunter.rankTitle} • Nv. {hunter.level}</Text><Text style={styles.muted}>{selectedHunter?.uid === hunter.uid ? "Selecionado" : "Toque para prescrever"}</Text></TouchableOpacity>) : <Text style={styles.muted}>Nenhum Caçador publicou vínculo para esta guilda ainda.</Text>}</View>
      <View style={styles.card}><Text style={styles.cardTitle}>MONTAR SÉRIE PRESCRITA</Text><TextInput style={styles.input} placeholder="Título da série" placeholderTextColor="#64748B" value={title} onChangeText={setTitle}/><TextInput style={styles.input} placeholder="Objetivo/orientação geral" placeholderTextColor="#64748B" value={objective} onChangeText={setObjective}/>
        <Text style={styles.label}>FILTRAR CATÁLOGO • CONTEXTO</Text><View style={styles.chips}>{CONTEXTS.map((item) => <TouchableOpacity key={item.value} style={[styles.chip, context === item.value && styles.chipActive]} onPress={() => setContext(item.value)}><Text style={styles.chipText}>{item.label}</Text></TouchableOpacity>)}</View>
        <Text style={styles.label}>EQUIPAMENTO</Text><View style={styles.chips}>{EQUIPMENT.map((item) => <TouchableOpacity key={item.value} style={[styles.chip, equipment === item.value && styles.chipActive]} onPress={() => setEquipment(item.value)}><Text style={styles.chipText}>{item.label}</Text></TouchableOpacity>)}</View>
        <Text style={styles.label}>EXERCÍCIOS DISPONÍVEIS • {availableExercises.length}</Text><View style={styles.chips}>{availableExercises.slice(0, 24).map((exercise) => <TouchableOpacity key={exercise.id} style={[styles.exerciseChip, selectedExercise?.id === exercise.id && styles.chipActive]} onPress={() => setSelectedExercise(exercise)}><Text style={styles.chipText}>{exercise.nome}</Text></TouchableOpacity>)}</View>
        {selectedExercise && <View style={styles.exerciseEditor}><Text style={styles.body}>{selectedExercise.nome}</Text><Text style={styles.muted}>{selectedExercise.descricao} • {selectedExercise.equipamento}</Text><View style={styles.row}><TextInput style={[styles.input, styles.smallInput]} placeholder="Séries" keyboardType="number-pad" value={sets} onChangeText={setSets}/><TextInput style={[styles.input, styles.smallInput]} placeholder="Reps" keyboardType="number-pad" value={reps} onChangeText={setReps}/><TextInput style={[styles.input, styles.smallInput]} placeholder="Tempo (s)" keyboardType="number-pad" value={duration} onChangeText={setDuration}/></View><TextInput style={styles.input} placeholder="Carga (ex.: 10 kg)" placeholderTextColor="#64748B" value={load} onChangeText={setLoad}/><TextInput style={styles.input} placeholder="Observação técnica" placeholderTextColor="#64748B" value={techNote} onChangeText={setTechNote}/><TouchableOpacity style={styles.secondaryButton} onPress={addExercise}><Text style={styles.buttonText}>Adicionar exercício</Text></TouchableOpacity></View>}
        {draftExercises.map((item) => <View key={item.exercise.id} style={styles.hunterRow}><Text style={styles.body}>{item.exercise.nome} • {item.sets} séries • {item.durationSeconds ? `${item.durationSeconds}s` : `${item.reps} reps`}</Text><Text style={styles.muted}>{item.load || "Sem carga definida"}{item.coachingNote ? ` • ${item.coachingNote}` : ""}</Text><TouchableOpacity onPress={() => setDraftExercises((current) => current.filter((entry) => entry.exercise.id !== item.exercise.id))}><Text style={styles.link}>Remover</Text></TouchableOpacity></View>)}
        <TouchableOpacity style={[styles.primaryButton, saving && styles.disabled]} onPress={() => void sendPrescription()} disabled={saving}><Text style={styles.primaryText}>{saving ? "ENVIANDO…" : "ENVIAR PRESCRIÇÃO"}</Text></TouchableOpacity>
      </View>
      <View style={styles.card}><Text style={styles.cardTitle}>AGUARDANDO AVALIAÇÃO</Text>{reviews.length ? reviews.map((review) => <View key={review.prescriptionId} style={styles.hunterRow}><Text style={styles.body}>Execução de {review.hunterUid.slice(0, 8)} • {new Date(review.updatedAt).toLocaleString()}</Text><Text style={styles.muted}>{review.exercises.filter((exercise) => exercise.completedSets.length > 0).length} exercício(s) com registro • {review.status}</Text></View>) : <Text style={styles.muted}>Ainda não há execuções aguardando avaliação.</Text>}</View>
    </>}

    <View style={styles.card}><Text style={styles.cardTitle}>SÉRIES PRESCRITAS PARA ESTE CAÇADOR</Text>{prescriptions.length ? prescriptions.map(({ workout, execution }) => <View key={workout.id} style={styles.workoutCard}><Text style={styles.workoutTitle}>{workout.title}</Text><Text style={styles.muted}>Professor: {workout.coachName} • Guilda: {workout.guildName}</Text>{workout.objective ? <Text style={styles.body}>Objetivo: {workout.objective}</Text> : null}<Text style={styles.muted}>Status: {execution?.status === "pending_review" ? "Aguardando avaliação" : execution?.status === "in_progress" ? "Em andamento" : "Prescrita"}</Text>
      {workout.exercises.map((item) => { const progress = execution?.exercises.find((entry) => entry.exerciseId === item.exercise.id); const completed = new Set(progress?.completedSets ?? []); return <View key={item.exercise.id} style={styles.exerciseRow}><Text style={styles.body}>{item.exercise.nome}</Text><Text style={styles.muted}>{item.sets} séries • {item.durationSeconds ? `${item.durationSeconds} s` : `${item.reps} repetições`}{item.load ? ` • ${item.load}` : ""}</Text><Text style={styles.muted}>Orientação: {item.coachingNote || item.exercise.descricao}</Text>{item.durationSeconds ? <TextInput style={styles.input} placeholder="Tempo executado (s)" placeholderTextColor="#64748B" keyboardType="number-pad" defaultValue={String(progress?.durationDoneSeconds || "")} onEndEditing={(event) => void updateExecution(workout, execution, (current) => ({ ...current, exercises: current.exercises.map((entry) => entry.exerciseId === item.exercise.id ? { ...entry, durationDoneSeconds: Number(event.nativeEvent.text) || 0 } : entry) }))}/> : <TextInput style={styles.input} placeholder="Repetições executadas" placeholderTextColor="#64748B" keyboardType="number-pad" defaultValue={String(progress?.repsDone || "")} onEndEditing={(event) => void updateExecution(workout, execution, (current) => ({ ...current, exercises: current.exercises.map((entry) => entry.exerciseId === item.exercise.id ? { ...entry, repsDone: Number(event.nativeEvent.text) || 0 } : entry) }))}/>}<TextInput style={styles.input} placeholder="Carga utilizada" placeholderTextColor="#64748B" defaultValue={progress?.loadDone || item.load} onEndEditing={(event) => void updateExecution(workout, execution, (current) => ({ ...current, exercises: current.exercises.map((entry) => entry.exerciseId === item.exercise.id ? { ...entry, loadDone: event.nativeEvent.text.trim() } : entry) }))}/><TextInput style={styles.input} placeholder="Observação da execução" placeholderTextColor="#64748B" defaultValue={progress?.note || ""} onEndEditing={(event) => void updateExecution(workout, execution, (current) => ({ ...current, exercises: current.exercises.map((entry) => entry.exerciseId === item.exercise.id ? { ...entry, note: event.nativeEvent.text.trim() } : entry) }))}/><View style={styles.chips}>{Array.from({ length: item.sets }, (_, index) => <TouchableOpacity key={index} style={[styles.chip, completed.has(index + 1) && styles.chipActive]} onPress={() => void updateExecution(workout, execution, (current) => ({ ...current, exercises: current.exercises.map((entry) => entry.exerciseId === item.exercise.id ? { ...entry, completedSets: completed.has(index + 1) ? entry.completedSets.filter((setNo) => setNo !== index + 1) : [...entry.completedSets, index + 1].sort((a, b) => a - b) } : entry) }))}><Text style={styles.chipText}>Série {index + 1} {completed.has(index + 1) ? "✓" : "○"}</Text></TouchableOpacity>)}</View></View>; })}
      {execution?.status !== "pending_review" && <View style={styles.row}><TouchableOpacity style={styles.secondaryButton} disabled={saving} onPress={() => void updateExecution(workout, execution, (current) => ({ ...current, status: "in_progress" }))}><Text style={styles.buttonText}>{execution ? "Salvar execução" : "Iniciar série"}</Text></TouchableOpacity><TouchableOpacity style={styles.primaryButton} disabled={saving} onPress={() => void updateExecution(workout, execution, (current) => ({ ...current, status: "pending_review", completedAt: Date.now() }))}><Text style={styles.primaryText}>Concluir e enviar</Text></TouchableOpacity></View>}{execution?.status === "pending_review" && <Text style={styles.reviewNotice}>Execução enviada ao Professor. Recompensas e drops aguardam avaliação na próxima etapa.</Text>}</View>) : <Text style={styles.muted}>Nenhuma série prescrita para você. A área fica disponível também para conta nova ou guilda sem dados publicados.</Text>}</View>
    {notice && <Text style={styles.notice}>{notice}</Text>}{error && <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text><TouchableOpacity onPress={() => setError(null)}><Text style={styles.link}>Fechar</Text></TouchableOpacity></View>}{saving && <Text style={styles.muted}>Salvando…</Text>}
  </ScrollView>;
}

const styles = StyleSheet.create({ container: { gap: 12, padding: 14, paddingBottom: 40, maxWidth: 900, width: "100%", alignSelf: "center" }, center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: "#050B14" }, header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, kicker: { color: "#22D3EE", fontSize: 10, fontWeight: "900", letterSpacing: 1.5 }, title: { color: "#F8FAFC", fontSize: 22, fontWeight: "900" }, subtitle: { color: "#94A3B8", lineHeight: 20 }, card: { gap: 10, padding: 14, backgroundColor: "#0B1728", borderWidth: 1, borderColor: "rgba(34,211,238,0.25)", borderRadius: 10 }, cardTitle: { color: "#22D3EE", fontWeight: "900", letterSpacing: 1 }, body: { color: "#E2E8F0", fontSize: 14 }, muted: { color: "#94A3B8", fontSize: 12, lineHeight: 18 }, label: { color: "#CBD5E1", fontSize: 11, fontWeight: "800", marginTop: 4 }, input: { color: "#F8FAFC", backgroundColor: "#050B14", borderWidth: 1, borderColor: "rgba(34,211,238,0.25)", borderRadius: 6, padding: 10, minWidth: 0 }, row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }, smallInput: { flex: 1, minWidth: 75 }, chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 }, chip: { paddingHorizontal: 9, paddingVertical: 7, borderRadius: 14, borderWidth: 1, borderColor: "#334155", backgroundColor: "#101D30" }, chipActive: { borderColor: "#22D3EE", backgroundColor: "rgba(34,211,238,0.2)" }, chipText: { color: "#E2E8F0", fontSize: 11 }, exerciseChip: { padding: 8, borderRadius: 8, borderWidth: 1, borderColor: "#334155", backgroundColor: "#101D30" }, exerciseEditor: { gap: 8, padding: 10, backgroundColor: "#101D30", borderRadius: 8 }, hunterRow: { gap: 5, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "#1E293B" }, selected: { borderColor: "#22D3EE", borderWidth: 1, borderRadius: 6, paddingHorizontal: 8 }, primaryButton: { backgroundColor: "#22D3EE", padding: 11, alignItems: "center", justifyContent: "center", borderRadius: 7, flexGrow: 1 }, primaryText: { color: "#06101B", fontSize: 12, fontWeight: "900" }, secondaryButton: { borderWidth: 1, borderColor: "#22D3EE", padding: 10, borderRadius: 7 }, buttonText: { color: "#E2E8F0", fontWeight: "800", fontSize: 12 }, disabled: { opacity: 0.5 }, workoutCard: { gap: 10, padding: 11, backgroundColor: "#101D30", borderRadius: 8 }, workoutTitle: { color: "#F8FAFC", fontWeight: "900", fontSize: 17 }, exerciseRow: { gap: 7, padding: 10, borderWidth: 1, borderColor: "#24364A", borderRadius: 8 }, link: { color: "#38BDF8", fontWeight: "800" }, notice: { color: "#67E8F9", padding: 10, backgroundColor: "rgba(34,211,238,0.1)", borderRadius: 6 }, errorBox: { gap: 7, padding: 10, backgroundColor: "rgba(248,113,113,0.12)", borderWidth: 1, borderColor: "#F87171", borderRadius: 6 }, errorText: { color: "#FCA5A5" }, reviewNotice: { color: "#FDE68A", fontSize: 12, lineHeight: 18 } });
