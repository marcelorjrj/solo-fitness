import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Exercise, ExerciseContext, ExerciseEquipment, filterExercises } from "../services/exerciseCatalog";
import { GuildMembership, loadGuildMembership } from "../services/guildService";
import { getRarityMeta } from "../services/itemDrops";
import { readCachedPlayerState, savePlayerState } from "../services/playerPersistence";
import {
  CoachReviewQueueItem,
  ExecutionStatus,
  GuildHunter,
  hasExecutionProgress,
  HunterPrescriptionItem,
  loadCoachEnabled,
  loadGuildHunters,
  loadGuildReviews,
  loadHunterPrescriptions,
  PrescribedExercise,
  PrescribedWorkout,
  PrescriptionExecution,
  PrescriptionReview,
  PrescriptionStatus,
  reconcileHunterPrescribedState,
  ReviewOutcome,
  savePrescribedWorkout,
  deletePrescribedWorkout,
  loadMyPrescriptions,
  savePrescriptionExecution,
  submitPrescriptionReview,
  deleteWorkoutTemplate,
  loadWorkoutTemplates,
  saveWorkoutTemplate,
  WorkoutTemplate,
} from "../services/prescribedWorkout";
import { DropRewardBanner } from "./DropRewardBanner";
import { loadRecentActivities, relativeDay } from "../services/activities";
import { auth } from "../firebaseConfig";
import {
  canPrescribe,
  GuildRole,
  isMasterEmail,
  loadGuildMembers,
  loadMyGuildRole,
  loadMyMemberships,
  loadGuilds,
  ROLE_LABEL,
} from "../services/community";

interface Props {
  uid: string;
  displayName: string;
  onSyncPrescriptions?: (items: HunterPrescriptionItem[]) => Promise<void> | void;
  onViewInventory?: () => void;
  /** Modo Profissional: força a guilda (seletor fica fora do painel). */
  forcedGuildId?: string | null;
  onPendingReviewsChange?: (count: number) => void;
}

type ContextFilter = ExerciseContext;
type EquipmentFilter = ExerciseEquipment | "qualquer";
interface ExerciseDraftInput {
  repsDone?: string;
  durationDoneSeconds?: string;
  loadDone?: string;
  note?: string;
}

const CONTEXTS: Array<{ value: ContextFilter; label: string }> = [
  { value: "todos", label: "Todos" },
  { value: "superior", label: "Superior" },
  { value: "inferior", label: "Inferior" },
  { value: "cardio", label: "Cardio" },
  { value: "mobilidade", label: "Mobilidade" },
  { value: "core", label: "Core" },
];
const EQUIPMENT: Array<{ value: EquipmentFilter; label: string }> = [
  { value: "qualquer", label: "Qualquer" },
  { value: "peso_corporal", label: "Corporal" },
  { value: "halteres", label: "Halteres" },
  { value: "barra_anilhas", label: "Barra" },
  { value: "elastico", label: "Elástico" },
  { value: "polia_maquina", label: "Máquina" },
  { value: "rua_pista", label: "Rua/pista" },
];

const STATUS_STEPS: Array<{ key: PrescriptionStatus; label: string }> = [
  { key: "assigned", label: "Prescrita" },
  { key: "in_progress", label: "Em andamento" },
  { key: "executed", label: "Executado" },
  { key: "pending_review", label: "Aguardando avaliação" },
  { key: "evaluated", label: "Avaliado" },
];

function getStatusLabel(status: PrescriptionStatus, review: PrescriptionReview | null): string {
  if (status === "evaluated") {
    return review?.outcome === "needs_adjustment" ? "Avaliado • Ajuste solicitado" : "Avaliado • Aprovado";
  }
  return STATUS_STEPS.find((step) => step.key === status)?.label ?? "Prescrita";
}

function makeExecution(workout: PrescribedWorkout, previous: PrescriptionExecution | null, uid: string, hunterName: string): PrescriptionExecution {
  const now = Date.now();
  return previous ?? {
    prescriptionId: workout.id,
    hunterUid: uid,
    hunterName,
    coachUid: workout.coachUid,
    guildId: workout.guildId,
    status: "in_progress",
    startedAt: now,
    updatedAt: now,
    executedAt: null,
    submittedForReviewAt: null,
    completedAt: null,
    evaluatedAt: null,
    exercises: workout.exercises.map((item) => ({
      exerciseId: item.exercise.id,
      completedSets: [],
      repsDone: 0,
      durationDoneSeconds: 0,
      loadDone: item.load,
      note: "",
    })),
    prescriptionTitle: workout.title,
    replaceDailyQuests: workout.replaceDailyQuests === true,
  };
}

function mergeDraftIntoExecution(
  workout: PrescribedWorkout,
  execution: PrescriptionExecution,
  drafts: Record<string, ExerciseDraftInput>,
): PrescriptionExecution {
  return {
    ...execution,
    exercises: workout.exercises.map((item) => {
      const existing = execution.exercises.find((entry) => entry.exerciseId === item.exercise.id) ?? {
        exerciseId: item.exercise.id,
        completedSets: [],
        repsDone: 0,
        durationDoneSeconds: 0,
        loadDone: item.load,
        note: "",
      };
      const draft = drafts[`${workout.id}:${item.exercise.id}`];
      if (!draft) return existing;
      return {
        ...existing,
        repsDone: draft.repsDone !== undefined ? Math.max(0, Number(draft.repsDone) || 0) : existing.repsDone,
        durationDoneSeconds:
          draft.durationDoneSeconds !== undefined
            ? Math.max(0, Number(draft.durationDoneSeconds) || 0)
            : existing.durationDoneSeconds,
        loadDone: draft.loadDone !== undefined ? draft.loadDone.trim() : existing.loadDone,
        note: draft.note !== undefined ? draft.note.trim() : existing.note,
      };
    }),
  };
}

export function CoachPanel({ uid, displayName, onSyncPrescriptions, onViewInventory, forcedGuildId, onPendingReviewsChange }: Props) {
  const [membership, setMembership] = useState<GuildMembership | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [role, setRole] = useState<GuildRole | null>(null);
  const [legacyCoach, setLegacyCoach] = useState(false);
  const [myPrescriptions, setMyPrescriptions] = useState<PrescribedWorkout[]>([]);
  const [openSection, setOpenSection] = useState<"prescrever" | "avaliar" | "historico" | "modelos" | "aderencia" | "minhas">("prescrever");
  const master = isMasterEmail(auth.currentUser?.email);
  const [hunters, setHunters] = useState<GuildHunter[]>([]);
  const [prescriptions, setPrescriptions] = useState<HunterPrescriptionItem[]>([]);
  const [pendingReviews, setPendingReviews] = useState<CoachReviewQueueItem[]>([]);
  const [evaluatedReviews, setEvaluatedReviews] = useState<CoachReviewQueueItem[]>([]);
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
  const [replaceDailyQuests, setReplaceDailyQuests] = useState(false);
  const [exerciseDrafts, setExerciseDrafts] = useState<Record<string, ExerciseDraftInput>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [lastCoachReview, setLastCoachReview] = useState<PrescriptionReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guildKind, setGuildKind] = useState<"academia" | "comunidade">("academia");
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [confirmDeleteTemplateId, setConfirmDeleteTemplateId] = useState<string | null>(null);
  /** Última atividade registrada de cada aluno (null = nenhuma encontrada). */
  const [lastActivityByUid, setLastActivityByUid] = useState<Record<string, number | null>>({});

  const availableExercises = useMemo(
    () => filterExercises({ nivel: 50, contexto: context, equipamento: equipment }),
    [context, equipment]
  );

  const syncWithHostPlayer = useCallback(
    async (assigned: HunterPrescriptionItem[]) => {
      if (onSyncPrescriptions) {
        await onSyncPrescriptions(assigned);
        return;
      }
      const cached = await readCachedPlayerState(uid);
      if (cached) {
        const reconciled = reconcileHunterPrescribedState(cached, assigned);
        if (reconciled.changed) await savePlayerState(uid, reconciled.state);
      }
    },
    [onSyncPrescriptions, uid]
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [guild, legacy, assigned] = await Promise.all([
        loadGuildMembership(uid),
        loadCoachEnabled(uid),
        loadHunterPrescriptions(uid),
      ]);
      let effectiveGuild = guild;
      const allGuilds = await loadGuilds().catch(() => []);
      if (forcedGuildId) {
        const guildDoc = allGuilds.find((entry) => entry.guildId === forcedGuildId);
        effectiveGuild = {
          guildId: forcedGuildId,
          guildNome: guildDoc?.nome ?? forcedGuildId,
          guildRegiao: guildDoc?.regiao ?? "",
          guildJoinedAt: Date.now(),
        };
      } else if (!effectiveGuild) {
        const mine = await loadMyMemberships(uid).catch(() => []);
        const active = mine.find((entry) => entry.status === "active");
        if (active) {
          const guildDoc = allGuilds.find((entry) => entry.guildId === active.guildId);
          effectiveGuild = {
            guildId: active.guildId,
            guildNome: guildDoc?.nome ?? active.guildId,
            guildRegiao: guildDoc?.regiao ?? "",
            guildJoinedAt: active.requestedAt,
          };
        }
      }
      const effectiveKind =
        allGuilds.find((entry) => entry.guildId === effectiveGuild?.guildId)?.kind ?? "academia";
      setGuildKind(effectiveKind);
      setMembership(effectiveGuild);
      setLegacyCoach(legacy);
      setPrescriptions(assigned);
      const member = effectiveGuild ? await loadMyGuildRole(effectiveGuild.guildId, uid).catch(() => null) : null;
      setRole(member?.status === "active" ? member.role : null);
      // Guilda da comunidade (sem CNPJ) não prescreve nem avalia.
      const canCoach =
        effectiveKind !== "comunidade" &&
        canPrescribe(member?.role ?? null, member?.status ?? null, master);
      setEnabled(canCoach);

      if (effectiveGuild) {
        const guild = effectiveGuild;
        const [rankingHunters, guildMembers] = await Promise.all([
          loadGuildHunters(guild.guildId).catch(() => [] as GuildHunter[]),
          loadGuildMembers(guild.guildId).catch(() => []),
        ]);
        const byUid = new Map(rankingHunters.map((hunter) => [hunter.uid, hunter]));
        guildMembers
          .filter((entry) => entry.status === "active")
          .forEach((entry) => {
            if (!byUid.has(entry.uid)) {
              byUid.set(entry.uid, {
                uid: entry.uid,
                name: entry.displayName,
                level: 1,
                rankTitle: ROLE_LABEL[entry.role],
                guildId: guild.guildId,
              });
            }
          });
        const hunterList = [...byUid.values()].sort((a, b) => a.name.localeCompare(b.name));
        setHunters(hunterList);
        if (canCoach) {
          setTemplates(await loadWorkoutTemplates(uid).catch(() => [] as WorkoutTemplate[]));
          // Aderência: última atividade de cada aluno (limitado p/ não pesar).
          const alunos = hunterList.filter((hunter) => hunter.uid !== uid).slice(0, 40);
          const lastActivities = await Promise.all(
            alunos.map(async (hunter) => {
              const recent = await loadRecentActivities(hunter.uid, 1).catch(() => []);
              return [hunter.uid, recent[0]?.createdAt ?? null] as const;
            })
          );
          setLastActivityByUid(Object.fromEntries(lastActivities));
          setMyPrescriptions(await loadMyPrescriptions(uid).catch(() => []));
          const queue = await loadGuildReviews(guild.guildId, uid);
          setPendingReviews(queue.pending);
          onPendingReviewsChange?.(queue.pending.length);
          setEvaluatedReviews(queue.evaluated);
        } else {
          setTemplates([]);
          setLastActivityByUid({});
          setMyPrescriptions([]);
          setPendingReviews([]);
          setEvaluatedReviews([]);
        }
      } else {
        setHunters([]);
        setPendingReviews([]);
        setEvaluatedReviews([]);
      }

      await syncWithHostPlayer(assigned);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar a guilda e as séries.");
    } finally {
      setLoading(false);
    }
  }, [syncWithHostPlayer, uid, forcedGuildId, master, onPendingReviewsChange]);

  useEffect(() => {
    void refresh();
  }, [refresh]);


  const addExercise = () => {
    if (!selectedExercise) {
      setError("Escolha um exercício do catálogo.");
      return;
    }
    const count = Number(sets);
    const repCount = Number(reps);
    const durationCount = Number(duration);
    if (
      !Number.isInteger(count) ||
      count < 1 ||
      count > 20 ||
      (!duration && (!Number.isInteger(repCount) || repCount < 1)) ||
      (duration && (!Number.isFinite(durationCount) || durationCount < 1))
    ) {
      setError("Informe séries válidas e repetições ou tempo em segundos.");
      return;
    }
    setDraftExercises((current) => [
      ...current.filter((item) => item.exercise.id !== selectedExercise.id),
      {
        exercise: selectedExercise,
        sets: count,
        reps: duration ? 0 : repCount,
        durationSeconds: duration ? durationCount : 0,
        load: load.trim(),
        coachingNote: techNote.trim(),
      },
    ]);
    setSelectedExercise(null);
    setLoad("");
    setTechNote("");
    setDuration("");
    setNotice("Exercício adicionado à série.");
    setError(null);
  };

  const sendPrescription = async () => {
    if (!enabled || !membership) {
      setError("Você precisa ser dono ou professor da guilda (ou master) para prescrever.");
      return;
    }
    if (!selectedHunter) {
      setError("Selecione um Caçador da guilda.");
      return;
    }
    if (!title.trim() || draftExercises.length === 0) {
      setError("Informe título e ao menos um exercício.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const now = new Date();
      const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const workout: PrescribedWorkout = {
        id: `prescription-${uid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        hunterUid: selectedHunter.uid,
        hunterName: selectedHunter.name,
        coachUid: uid,
        coachName: displayName,
        guildId: membership.guildId,
        guildName: membership.guildNome,
        title: title.trim(),
        objective: objective.trim(),
        exercises: draftExercises,
        status: "assigned",
        createdAt: Date.now(),
        replaceDailyQuests,
        replaceMissionDateKey: replaceDailyQuests ? dateKey : undefined,
      };
      await savePrescribedWorkout(workout);
      setTitle("");
      setObjective("");
      setDraftExercises([]);
      setReplaceDailyQuests(false);
      setNotice(
        replaceDailyQuests
          ? `Série enviada para ${selectedHunter.name}. As missões diárias desse Caçador serão substituídas pelo treino do dia.`
          : `Série enviada para ${selectedHunter.name}.`
      );
      await refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Falha ao enviar a série.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (saving) return;
    if (!title.trim() || draftExercises.length === 0) {
      setError("Monte a série (título + exercícios) antes de salvar como modelo.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await saveWorkoutTemplate({
        coachUid: uid,
        nome: title.trim(),
        objetivo: objective.trim() || undefined,
        exercicios: draftExercises,
      });
      setTemplates(await loadWorkoutTemplates(uid).catch(() => templates));
      setNotice(`Modelo "${title.trim()}" salvo! Use em outros alunos quando quiser.`);
    } catch (templateError) {
      setError(templateError instanceof Error ? templateError.message : "Não consegui salvar o modelo.");
    } finally {
      setSaving(false);
    }
  };

  const applyTemplate = (template: WorkoutTemplate) => {
    setTitle(template.nome);
    setObjective(template.objetivo ?? "");
    // Cópia para editar sem alterar o modelo salvo.
    setDraftExercises(
      template.exercicios.map((item) => ({ ...item, exercise: { ...item.exercise } }))
    );
    setError(null);
    setNotice(
      selectedHunter
        ? `Modelo "${template.nome}" aplicado para ${selectedHunter.name}. Confira e envie a prescrição.`
        : `Modelo "${template.nome}" aplicado. Agora escolha o aluno na lista acima e envie.`
    );
  };

  const handleDeleteTemplate = async (template: WorkoutTemplate) => {
    if (confirmDeleteTemplateId !== template.id) {
      setConfirmDeleteTemplateId(template.id);
      return;
    }
    setConfirmDeleteTemplateId(null);
    setSaving(true);
    try {
      await deleteWorkoutTemplate(template.id);
      setTemplates((current) => current.filter((entry) => entry.id !== template.id));
      setNotice(`Modelo "${template.nome}" excluído.`);
    } catch {
      setError("Não consegui excluir o modelo agora.");
    } finally {
      setSaving(false);
    }
  };

  const setExerciseDraftField = (
    workoutId: string,
    exerciseId: string,
    field: keyof ExerciseDraftInput,
    value: string,
  ) => {
    const key = `${workoutId}:${exerciseId}`;
    setExerciseDrafts((current) => ({
      ...current,
      [key]: { ...current[key], [field]: value },
    }));
  };

  const updateExecution = async (
    workout: PrescribedWorkout,
    oldExecution: PrescriptionExecution | null,
    edit: (current: PrescriptionExecution) => PrescriptionExecution,
    options?: { requireProgress?: boolean; successMessage?: string },
  ) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const base = makeExecution(workout, oldExecution, uid, displayName);
      const merged = mergeDraftIntoExecution(workout, base, exerciseDrafts);
      const edited = edit(merged);
      if (options?.requireProgress && !hasExecutionProgress(edited)) {
        setError("Registre ao menos uma série marcada, repetição ou tempo executado antes de concluir.");
        return;
      }
      const now = Date.now();
      const updated: PrescriptionExecution = {
        ...edited,
        hunterName: displayName,
        updatedAt: now,
      };
      await savePrescriptionExecution(updated);

      const nextPrescriptions = prescriptions.map((item) =>
        item.workout.id === workout.id
          ? { ...item, execution: updated, effectiveStatus: updated.status as PrescriptionStatus }
          : item
      );
      setPrescriptions(nextPrescriptions);
      setNotice(
        options?.successMessage ??
          (updated.status === "pending_review"
            ? "Treino enviado para a fila de avaliação do Professor."
            : updated.status === "executed"
              ? "Treino marcado como Executado. Envie para avaliação quando estiver pronto."
              : "Execução salva.")
      );
      await syncWithHostPlayer(nextPrescriptions);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Não foi possível salvar a execução.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePrescription = async (workout: PrescribedWorkout) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await deletePrescribedWorkout(uid, workout.id);
      setNotice(`Série "${workout.title}" removida.`);
      await refresh();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Não foi possível remover a série.");
    } finally {
      setSaving(false);
    }
  };

  const handleEvaluate = async (item: CoachReviewQueueItem, outcome: ReviewOutcome) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const noteKey = `${item.execution.prescriptionId}:${item.execution.hunterUid}`;
      const feedbackNote = reviewNotes[noteKey] ?? "";
      const result = await submitPrescriptionReview({
        workout: item.workout,
        execution: item.execution,
        hunterName: item.hunterName,
        hunterLevel: item.hunterLevel,
        coachUid: uid,
        coachName: displayName,
        outcome,
        feedbackNote,
      });

      setLastCoachReview(result.review);
      setReviewNotes((current) => {
        const next = { ...current };
        delete next[noteKey];
        return next;
      });
      setNotice(
        result.duplicate
          ? "Esta entrega já havia sido avaliada anteriormente."
          : outcome === "approved"
            ? `Treino de ${item.hunterName} aprovado! +${result.review.xpAwarded} XP, +${result.review.coinsAwarded} moedas${result.review.droppedItem ? ` e drop: ${result.review.droppedItem.nome}` : ""}.`
            : `Avaliação registrada: ajuste solicitado para ${item.hunterName}.`
      );
      await refresh();
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : "Não foi possível registrar a avaliação.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#22D3EE" />
        <Text style={styles.muted}>Carregando Professor e séries…</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.cardTitle}>🎓 Professor</Text>
        <TouchableOpacity style={styles.secondaryButton} onPress={() => void refresh()} disabled={saving}>
          <Text style={styles.buttonText}>Atualizar</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        
        <Text style={styles.body}>
          {master
            ? "Master — acesso total a todas as guildas."
            : role
              ? `${ROLE_LABEL[role]}${membership ? ` em ${membership.guildNome}` : ""}.`
              : membership
                ? `Aluno em ${membership.guildNome}. Prescrever e avaliar é papel do dono e dos professores.`
                : "Sem guilda vinculada. Entre numa academia na lista acima."}
        </Text>
        {guildKind === "comunidade" && (
          <Text style={styles.muted}>
            👥 Grupo sem CNPJ: desafio e social. Prescrever é só em academia verificada, com professor liberado.
          </Text>
        )}
        {!enabled && legacyCoach && (
          <Text style={styles.muted}>
            Professor agora é liberado pelo dono da academia ou pelo master.
          </Text>
        )}
      </View>

      {enabled && (
        <View style={styles.sectionRow}>
          {(
            [
              { key: "prescrever", label: "✏️ Prescrever" },
              { key: "avaliar", label: `✅ Avaliar (${pendingReviews.length})` },
              { key: "aderencia", label: "👀 Aderência" },
              { key: "modelos", label: `📋 Modelos (${templates.length})` },
              { key: "historico", label: "🕘 Histórico" },
              { key: "minhas", label: "🏋️ Minhas séries" },
            ] as const
          ).map((section) => (
            <TouchableOpacity
              key={section.key}
              style={[styles.sectionBtn, openSection === section.key && styles.sectionBtnActive]}
              onPress={() => setOpenSection(section.key)}
            >
              <Text style={[styles.sectionBtnText, openSection === section.key && styles.sectionBtnTextActive]}>
                {openSection === section.key ? "▾ " : "▸ "}
                {section.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {enabled && membership && (
        <View style={[styles.selectedBanner, selectedHunter && styles.selectedBannerOn]}>
          <Text style={styles.selectedBannerText}>
            {selectedHunter ? `🎯 Aluno: ${selectedHunter.name}` : "🎯 Escolha um aluno em Prescrever"}
          </Text>
        </View>
      )}

      {enabled && membership && openSection === "prescrever" && (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>👥 ALUNOS • {hunters.length}</Text>
            {hunters.length ? (
              hunters
                .filter((hunter) => hunter.uid !== uid)
                .map((hunter) => (
                  <TouchableOpacity
                    key={hunter.uid}
                    style={[styles.hunterRow, selectedHunter?.uid === hunter.uid && styles.selected]}
                    onPress={() => setSelectedHunter(hunter)}
                  >
                    <Text style={styles.body}>{hunter.name} • {hunter.rankTitle} • Nv. {hunter.level}</Text>
                    <Text style={styles.muted}>{selectedHunter?.uid === hunter.uid ? "🎯 Aluno escolhido" : "Toque para escolher ›"}</Text>
                  </TouchableOpacity>
                ))
            ) : (
              <Text style={styles.muted}>Nenhum Caçador publicado nesta guilda ainda.</Text>
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>✏️ SÉRIE{selectedHunter ? ` PARA ${selectedHunter.name.toUpperCase()}` : ""}</Text>
            <TextInput style={styles.input} placeholder="Título da série" placeholderTextColor="#64748B" value={title} onChangeText={setTitle} />
            <TextInput style={styles.input} placeholder="Objetivo/orientação geral" placeholderTextColor="#64748B" value={objective} onChangeText={setObjective} />
            <Text style={styles.label}>CONTEXTO</Text>
            <View style={styles.chips}>
              {CONTEXTS.map((item) => (
                <TouchableOpacity key={item.value} style={[styles.chip, context === item.value && styles.chipActive]} onPress={() => setContext(item.value)}>
                  <Text style={styles.chipText}>{item.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>EQUIPAMENTO</Text>
            <View style={styles.chips}>
              {EQUIPMENT.map((item) => (
                <TouchableOpacity key={item.value} style={[styles.chip, equipment === item.value && styles.chipActive]} onPress={() => setEquipment(item.value)}>
                  <Text style={styles.chipText}>{item.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity style={[styles.replaceToggle, replaceDailyQuests && styles.replaceToggleActive]} onPress={() => setReplaceDailyQuests((value) => !value)}>
              <Text style={styles.replaceToggleText}>
                {replaceDailyQuests ? "✓ Substituir missões diárias por esta série" : "○ Manter missões diárias separadas"}
              </Text>
            </TouchableOpacity>
            <Text style={styles.label}>EXERCÍCIOS • {availableExercises.length}</Text>
            <View style={styles.chips}>
              {availableExercises.slice(0, 24).map((exercise) => (
                <TouchableOpacity
                  key={exercise.id}
                  style={[styles.exerciseChip, selectedExercise?.id === exercise.id && styles.chipActive]}
                  onPress={() => setSelectedExercise(exercise)}
                >
                  <Text style={styles.chipText}>{exercise.nome}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {selectedExercise && (
              <View style={styles.exerciseEditor}>
                <Text style={styles.body}>{selectedExercise.nome}</Text>
                <Text style={styles.muted}>{selectedExercise.descricao}</Text>
                <View style={styles.row}>
                  <TextInput style={[styles.input, styles.smallInput]} placeholder="Séries" placeholderTextColor="#64748B" keyboardType="number-pad" value={sets} onChangeText={setSets} />
                  <TextInput style={[styles.input, styles.smallInput]} placeholder="Reps" placeholderTextColor="#64748B" keyboardType="number-pad" value={reps} onChangeText={setReps} />
                  <TextInput style={[styles.input, styles.smallInput]} placeholder="Tempo (s)" placeholderTextColor="#64748B" keyboardType="number-pad" value={duration} onChangeText={setDuration} />
                </View>
                <TextInput style={styles.input} placeholder="Carga (ex.: 10 kg)" placeholderTextColor="#64748B" value={load} onChangeText={setLoad} />
                <TextInput style={styles.input} placeholder="Observação técnica" placeholderTextColor="#64748B" value={techNote} onChangeText={setTechNote} />
                <TouchableOpacity style={styles.secondaryButton} onPress={addExercise}>
                  <Text style={styles.buttonText}>Adicionar exercício</Text>
                </TouchableOpacity>
              </View>
            )}
            {draftExercises.map((item) => (
              <View key={item.exercise.id} style={styles.hunterRow}>
                <Text style={styles.body}>{item.exercise.nome} • {item.sets} séries • {item.durationSeconds ? `${item.durationSeconds}s` : `${item.reps} reps`}</Text>
                <Text style={styles.muted}>{item.load || "Sem carga"}{item.coachingNote ? ` • ${item.coachingNote}` : ""}</Text>
                <TouchableOpacity style={styles.linkBtn} onPress={() => setDraftExercises((current) => current.filter((entry) => entry.exercise.id !== item.exercise.id))}>
                  <Text style={styles.link}>Remover</Text>
                </TouchableOpacity>
              </View>
            ))}
            <TouchableOpacity style={[styles.primaryButton, saving && styles.disabled]} onPress={() => void sendPrescription()} disabled={saving}>
              <Text style={styles.primaryText}>{saving ? "ENVIANDO…" : selectedHunter ? `ENVIAR PARA ${selectedHunter.name.toUpperCase()}` : "ESCOLHA UM ALUNO ACIMA"}</Text>
            </TouchableOpacity>
          </View>

        </>
      )}

      {enabled && membership && openSection === "avaliar" && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>✅ AVALIAR • {pendingReviews.length}</Text>
            {lastCoachReview && (
              <View style={styles.reviewSummaryBox}>
                <Text style={styles.body}>
                  Última avaliação: {lastCoachReview.hunterName} — {lastCoachReview.outcome === "approved" ? "Aprovado" : "Ajuste solicitado"}
                </Text>
                <Text style={styles.muted}>{lastCoachReview.dropReason}</Text>
                {lastCoachReview.droppedItem && (
                  <DropRewardBanner
                    item={lastCoachReview.droppedItem}
                    sourceLabel={`Item sorteado para ${lastCoachReview.hunterName}`}
                    onDismiss={() => setLastCoachReview(null)}
                  />
                )}
              </View>
            )}

            {pendingReviews.length ? (
              pendingReviews.map((item) => {
                const key = `${item.execution.prescriptionId}:${item.execution.hunterUid}`;
                const submittedTs = item.execution.submittedForReviewAt ?? item.execution.updatedAt;
                return (
                  <View key={key} style={styles.reviewCard}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.workoutTitle}>{item.hunterName}</Text>
                      <Text style={styles.pendingPill}>AGUARDANDO AVALIAÇÃO</Text>
                    </View>
                    <Text style={styles.muted}>
                      {item.hunterRankTitle} • Nv. {item.hunterLevel} • Série: {item.workout?.title || item.execution.prescriptionTitle || "Série prescrita"}
                    </Text>
                    <Text style={styles.muted}>
                      Enviado em {new Date(submittedTs).toLocaleString()}
                      {item.execution.executedAt ? ` • Executado em ${new Date(item.execution.executedAt).toLocaleString()}` : ""}
                    </Text>

                    {item.execution.exercises.map((entry) => {
                      const prescribed = item.workout?.exercises.find((ex) => ex.exercise.id === entry.exerciseId);
                      const exerciseLabel = prescribed?.exercise.nome ?? entry.exerciseId;
                      const prescribedSets = prescribed?.sets ?? Math.max(1, entry.completedSets.length);
                      return (
                        <View key={entry.exerciseId} style={styles.reviewExerciseRow}>
                          <Text style={styles.body}>{exerciseLabel}</Text>
                          <Text style={styles.muted}>
                            Executado: {entry.completedSets.length}/{prescribedSets} séries •{" "}
                            {entry.durationDoneSeconds ? `${entry.durationDoneSeconds}s` : `${entry.repsDone} reps`}
                            {entry.loadDone ? ` • Carga: ${entry.loadDone}` : ""}
                          </Text>
                          {entry.note ? <Text style={styles.muted}>Obs. do aluno: {entry.note}</Text> : null}
                        </View>
                      );
                    })}

                    <TextInput
                      style={styles.input}
                      placeholder="Parecer da avaliação (ex.: execução normal e técnica firme)"
                      placeholderTextColor="#64748B"
                      value={reviewNotes[key] ?? ""}
                      onChangeText={(text) => setReviewNotes((current) => ({ ...current, [key]: text }))}
                    />
                    <View style={styles.row}>
                      <TouchableOpacity
                        style={[styles.approveButton, saving && styles.disabled]}
                        disabled={saving}
                        onPress={() => void handleEvaluate(item, "approved")}
                      >
                        <Text style={styles.primaryText}>Aprovar (execução normal)</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.adjustButton, saving && styles.disabled]}
                        disabled={saving}
                        onPress={() => void handleEvaluate(item, "needs_adjustment")}
                      >
                        <Text style={styles.adjustText}>Solicitar ajuste</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            ) : (
              <Text style={styles.muted}>Nenhuma execução aguardando avaliação.</Text>
            )}
          </View>
      )}

      {enabled && membership && openSection === "aderencia" && (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>👀 ADERÊNCIA DOS ALUNOS</Text>
            {hunters.filter((hunter) => hunter.uid !== uid).length === 0 ? (
              <Text style={styles.muted}>
                Nenhum aluno ainda. Convide com o cartaz da guilda!
              </Text>
            ) : (
              [...hunters]
                .filter((hunter) => hunter.uid !== uid)
                .sort(
                  (a, b) =>
                    (lastActivityByUid[a.uid] ?? 0) - (lastActivityByUid[b.uid] ?? 0)
                )
                .map((hunter) => {
                  const lastAt = lastActivityByUid[hunter.uid] ?? null;
                  const sumiu = !lastAt || Date.now() - lastAt >= 7 * 86_400_000;
                  return (
                    <TouchableOpacity
                      key={hunter.uid}
                      style={styles.hunterRow}
                      onPress={() => setSelectedHunter(hunter)}
                    >
                      <Text style={styles.body}>
                        {sumiu ? "😴" : "🔥"} {hunter.name}
                      </Text>
                      <Text style={sumiu ? styles.adherenceGone : styles.adherenceOk}>
                        {lastAt
                          ? sumiu
                            ? `😴 Sumiu há ${relativeDay(lastAt)} — toque para prescrever`
                            : `Treinou esta semana (${relativeDay(lastAt)}) ✓`
                          : "Sem treino ainda — toque para prescrever"}
                      </Text>
                    </TouchableOpacity>
                  );
                })
            )}
          </View>

        </>
      )}

      {enabled && membership && openSection === "modelos" && (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>📋 MODELOS DE SÉRIE • {templates.length}</Text>
            <Text style={styles.muted}>Monte em Prescrever, salve aqui e aplique em outro aluno.</Text>
            <TouchableOpacity
              style={[styles.secondaryButton, (saving || !title.trim() || draftExercises.length === 0) && styles.disabled]}
              disabled={saving || !title.trim() || draftExercises.length === 0}
              onPress={() => void handleSaveTemplate()}
            >
              <Text style={styles.buttonText}>
                {title.trim() && draftExercises.length
                  ? `💾 Salvar "${title.trim()}" como modelo`
                  : "💾 Salvar série atual (monte em Prescrever)"}
              </Text>
            </TouchableOpacity>
            {templates.length ? (
              templates.map((template) => (
                <View key={template.id} style={styles.hunterRow}>
                  <Text style={styles.body}>{template.nome}</Text>
                  <Text style={styles.muted}>
                    {template.exercicios.length} exercícios
                    {template.objetivo ? ` • ${template.objetivo}` : ""}
                  </Text>
                  <View style={styles.row}>
                    <TouchableOpacity
                      style={styles.secondaryButton}
                      disabled={saving}
                      onPress={() => applyTemplate(template)}
                    >
                      <Text style={styles.buttonText}>
                        {selectedHunter ? `Aplicar para ${selectedHunter.name}` : "Aplicar modelo"}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.secondaryButton}
                      disabled={saving}
                      onPress={() => void handleDeleteTemplate(template)}
                    >
                      <Text style={styles.buttonText}>
                        {confirmDeleteTemplateId === template.id ? "Confirmar exclusão?" : "Excluir"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            ) : (
              <Text style={styles.muted}>Nenhum modelo ainda. Monte uma série em Prescrever e salve.</Text>
            )}
          </View>

        </>
      )}

      {enabled && membership && openSection === "historico" && (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>SÉRIES QUE VOCÊ PRESCREVEU • {myPrescriptions.length}</Text>
            {myPrescriptions.length ? (
              myPrescriptions.map((workout) => (
                <View key={workout.id} style={styles.hunterRow}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.body}>{workout.title}</Text>
                    <TouchableOpacity style={styles.linkBtn} disabled={saving} onPress={() => void handleDeletePrescription(workout)}>
                      <Text style={styles.link}>Excluir</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.muted}>
                    Para {workout.hunterName} • {workout.exercises.length} exercícios • {new Date(workout.createdAt).toLocaleDateString()}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={styles.muted}>Você ainda não prescreveu nenhuma série.</Text>
            )}
          </View>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>AVALIAÇÕES REALIZADAS • {evaluatedReviews.length}</Text>
            {evaluatedReviews.length ? (
              evaluatedReviews.slice(0, 10).map((item) => {
                const review = item.review;
                const dropRarity = review?.droppedItem ? getRarityMeta(review.droppedItem.raridade) : null;
                return (
                  <View key={`${item.execution.prescriptionId}-${item.execution.hunterUid}-${review?.id ?? "eval"}`} style={styles.hunterRow}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.body}>{item.hunterName} • {item.workout?.title || item.execution.prescriptionTitle || "Série"}</Text>
                      <Text style={review?.outcome === "approved" ? styles.approvedPill : styles.adjustPill}>
                        {review?.outcome === "approved" ? "APROVADO" : "AJUSTE"}
                      </Text>
                    </View>
                    {review && (
                      <Text style={styles.muted}>
                        {new Date(review.evaluatedAt).toLocaleString()} • +{review.xpAwarded} XP • +{review.coinsAwarded} moedas
                        {review.feedbackNote ? ` • "${review.feedbackNote}"` : ""}
                      </Text>
                    )}
                    {review?.droppedItem && dropRarity && (
                      <Text style={[styles.dropInline, { color: dropRarity.color }]}>
                        ★ Drop ({dropRarity.label}): {review.droppedItem.nome}
                      </Text>
                    )}
                  </View>
                );
              })
            ) : (
              <Text style={styles.muted}>Nenhuma avaliação registrada ainda.</Text>
            )}
          </View>
        </>
      )}

      {(!enabled || openSection === "minhas") && (
      <View style={styles.card}>
        <Text style={styles.cardTitle}>🏋️ MINHAS SÉRIES</Text>
        {prescriptions.length ? (
          prescriptions.map(({ workout, execution, review, effectiveStatus }) => {
            const isEditable = effectiveStatus === "assigned" || effectiveStatus === "in_progress";
            const currentStepIndex = STATUS_STEPS.findIndex((step) => step.key === effectiveStatus);

            return (
              <View key={workout.id} style={styles.workoutCard}>
                <Text style={styles.workoutTitle}>{workout.title}</Text>
                <Text style={styles.muted}>Professor: {workout.coachName} • Guilda: {workout.guildName}</Text>
                {workout.objective ? <Text style={styles.body}>Objetivo: {workout.objective}</Text> : null}
                {workout.replaceDailyQuests && <Text style={styles.replaceNotice}>Esta série substitui as missões diárias de hoje.</Text>}

                <Text style={styles.statusHeadline}>Status: {getStatusLabel(effectiveStatus, review)}</Text>
                <View style={styles.stepperRow}>
                  {STATUS_STEPS.map((step, index) => {
                    const reached = index <= currentStepIndex;
                    const isCurrent = step.key === effectiveStatus;
                    return (
                      <View
                        key={step.key}
                        style={[
                          styles.stepPill,
                          reached && styles.stepPillReached,
                          isCurrent && styles.stepPillCurrent,
                        ]}
                      >
                        <Text style={[styles.stepText, reached && styles.stepTextReached]}>{step.label}</Text>
                      </View>
                    );
                  })}
                </View>

                {workout.exercises.map((item) => {
                  const progress = execution?.exercises.find((entry) => entry.exerciseId === item.exercise.id);
                  const draft = exerciseDrafts[`${workout.id}:${item.exercise.id}`];
                  const completed = new Set(progress?.completedSets ?? []);
                  const repsValue = draft?.repsDone ?? (progress?.repsDone ? String(progress.repsDone) : "");
                  const durationValue =
                    draft?.durationDoneSeconds ?? (progress?.durationDoneSeconds ? String(progress.durationDoneSeconds) : "");
                  const loadValue = draft?.loadDone ?? (progress?.loadDone || item.load);
                  const noteValue = draft?.note ?? (progress?.note || "");

                  return (
                    <View key={item.exercise.id} style={styles.exerciseRow}>
                      <Text style={styles.body}>{item.exercise.nome}</Text>
                      <Text style={styles.muted}>
                        Prescrito: {item.sets} séries • {item.durationSeconds ? `${item.durationSeconds}s` : `${item.reps} reps`}
                        {item.load ? ` • ${item.load}` : ""}
                      </Text>
                      <Text style={styles.muted}>Orientação: {item.coachingNote || item.exercise.descricao}</Text>

                      {isEditable ? (
                        <>
                          {item.durationSeconds ? (
                            <TextInput
                              style={styles.input}
                              placeholder="Tempo executado (s)"
                              placeholderTextColor="#64748B"
                              keyboardType="number-pad"
                              value={durationValue}
                              onChangeText={(text) => setExerciseDraftField(workout.id, item.exercise.id, "durationDoneSeconds", text)}
                            />
                          ) : (
                            <TextInput
                              style={styles.input}
                              placeholder="Repetições executadas"
                              placeholderTextColor="#64748B"
                              keyboardType="number-pad"
                              value={repsValue}
                              onChangeText={(text) => setExerciseDraftField(workout.id, item.exercise.id, "repsDone", text)}
                            />
                          )}
                          <TextInput
                            style={styles.input}
                            placeholder="Carga utilizada"
                            placeholderTextColor="#64748B"
                            value={loadValue}
                            onChangeText={(text) => setExerciseDraftField(workout.id, item.exercise.id, "loadDone", text)}
                          />
                          <TextInput
                            style={styles.input}
                            placeholder="Observação da execução"
                            placeholderTextColor="#64748B"
                            value={noteValue}
                            onChangeText={(text) => setExerciseDraftField(workout.id, item.exercise.id, "note", text)}
                          />
                          <View style={styles.chips}>
                            {Array.from({ length: item.sets }, (_, index) => {
                              const setNo = index + 1;
                              return (
                                <TouchableOpacity
                                  key={setNo}
                                  style={[styles.chip, completed.has(setNo) && styles.chipActive]}
                                  onPress={() =>
                                    void updateExecution(workout, execution, (current) => ({
                                      ...current,
                                      status: "in_progress",
                                      exercises: current.exercises.map((entry) =>
                                        entry.exerciseId === item.exercise.id
                                          ? {
                                              ...entry,
                                              completedSets: completed.has(setNo)
                                                ? entry.completedSets.filter((value) => value !== setNo)
                                                : [...entry.completedSets, setNo].sort((a, b) => a - b),
                                            }
                                          : entry
                                      ),
                                    }))
                                  }
                                >
                                  <Text style={styles.chipText}>Série {setNo} {completed.has(setNo) ? "✓" : "○"}</Text>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        </>
                      ) : (
                        <Text style={styles.muted}>
                          Registrado: {completed.size}/{item.sets} séries •{" "}
                          {item.durationSeconds ? `${progress?.durationDoneSeconds ?? 0}s` : `${progress?.repsDone ?? 0} reps`}
                          {progress?.loadDone ? ` • Carga: ${progress.loadDone}` : ""}
                          {progress?.note ? ` • Obs.: ${progress.note}` : ""}
                        </Text>
                      )}
                    </View>
                  );
                })}

                {isEditable && (
                  <View style={styles.row}>
                    <TouchableOpacity
                      style={[styles.secondaryButton, saving && styles.disabled]}
                      disabled={saving}
                      onPress={() =>
                        void updateExecution(workout, execution, (current) => ({
                          ...current,
                          status: "in_progress",
                        }))
                      }
                    >
                      <Text style={styles.buttonText}>{execution ? "Salvar progresso" : "Iniciar série"}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.secondaryButton, saving && styles.disabled]}
                      disabled={saving}
                      onPress={() =>
                        void updateExecution(
                          workout,
                          execution,
                          (current) => {
                            const now = Date.now();
                            return { ...current, status: "executed", executedAt: now, completedAt: now };
                          },
                          { requireProgress: true }
                        )
                      }
                    >
                      <Text style={styles.buttonText}>Concluir (Executado)</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.primaryButton, saving && styles.disabled]}
                      disabled={saving}
                      onPress={() =>
                        void updateExecution(
                          workout,
                          execution,
                          (current) => {
                            const now = Date.now();
                            return {
                              ...current,
                              status: "pending_review",
                              executedAt: current.executedAt ?? now,
                              completedAt: current.completedAt ?? now,
                              submittedForReviewAt: now,
                            };
                          },
                          { requireProgress: true }
                        )
                      }
                    >
                      <Text style={styles.primaryText}>Concluir e enviar</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {effectiveStatus === "executed" && (
                  <View style={styles.executedBox}>
                    <Text style={styles.executedNotice}>
                      Treino marcado como Executado. Confira seus registros e envie para a fila do Professor.
                    </Text>
                    <View style={styles.row}>
                      <TouchableOpacity
                        style={[styles.secondaryButton, saving && styles.disabled]}
                        disabled={saving}
                        onPress={() =>
                          void updateExecution(workout, execution, (current) => ({
                            ...current,
                            status: "in_progress",
                          }), { successMessage: "Execução reaberta para edição." })
                        }
                      >
                        <Text style={styles.buttonText}>Voltar e editar</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.primaryButton, saving && styles.disabled]}
                        disabled={saving}
                        onPress={() =>
                          void updateExecution(workout, execution, (current) => {
                            const now = Date.now();
                            return {
                              ...current,
                              status: "pending_review",
                              executedAt: current.executedAt ?? now,
                              completedAt: current.completedAt ?? now,
                              submittedForReviewAt: now,
                            };
                          })
                        }
                      >
                        <Text style={styles.primaryText}>Enviar para avaliação</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {effectiveStatus === "pending_review" && (
                  <Text style={styles.reviewNotice}>
                    Execução na fila do Professor. Aguardando confirmação para refletir recompensas e possível drop no Caçador.
                  </Text>
                )}

                {effectiveStatus === "evaluated" && review && (
                  <View style={[styles.evalResultBox, review.outcome === "approved" ? styles.evalApprovedBox : styles.evalAdjustBox]}>
                    <Text style={review.outcome === "approved" ? styles.approvedPill : styles.adjustPill}>
                      {review.outcome === "approved" ? "✓ AVALIADO — EXECUÇÃO NORMAL APROVADA" : "⚠ AVALIADO — AJUSTE SOLICITADO"}
                    </Text>
                    <Text style={styles.muted}>
                      Avaliado por {review.coachName} em {new Date(review.evaluatedAt).toLocaleString()}
                    </Text>
                    {review.feedbackNote ? <Text style={styles.body}>Parecer: {review.feedbackNote}</Text> : null}
                    {review.outcome === "approved" ? (
                      <Text style={styles.rewardSummary}>
                        Recompensas refletidas: +{review.xpAwarded} XP • +{review.coinsAwarded} moedas
                      </Text>
                    ) : (
                      <TouchableOpacity
                        style={[styles.secondaryButton, saving && styles.disabled]}
                        disabled={saving}
                        onPress={() =>
                          void updateExecution(
                            workout,
                            execution,
                            (current) => ({
                              ...current,
                              status: "in_progress",
                              submittedForReviewAt: null,
                              evaluatedAt: null,
                            }),
                            { successMessage: "Série reaberta para ajustes e novo envio." }
                          )
                        }
                      >
                        <Text style={styles.buttonText}>Ajustar e refazer execução</Text>
                      </TouchableOpacity>
                    )}
                    {review.droppedItem && (
                      <DropRewardBanner
                        item={review.droppedItem}
                        sourceLabel="Drop liberado na aprovação do Professor"
                        onViewInventory={onViewInventory}
                      />
                    )}
                  </View>
                )}

                {effectiveStatus === "in_progress" && review?.outcome === "needs_adjustment" && (
                  <View style={styles.evalAdjustBox}>
                    <Text style={styles.adjustPill}>Ajuste anterior do Professor</Text>
                    <Text style={styles.muted}>{review.feedbackNote || "Revise a execução e envie novamente para avaliação."}</Text>
                  </View>
                )}
              </View>
            );
          })
        ) : (
          <Text style={styles.muted}>Nenhuma série prescrita para esta conta.</Text>
        )}
      </View>
      )}

      {notice && <Text style={styles.notice}>{notice}</Text>}
      {error && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.linkBtn} onPress={() => setError(null)}>
            <Text style={styles.link}>Fechar</Text>
          </TouchableOpacity>
        </View>
      )}
      {saving && <Text style={styles.muted}>Salvando…</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, paddingBottom: 24, width: "100%" },
  center: { padding: 24, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: "#050B14", borderRadius: 10 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  kicker: { color: "#22D3EE", fontSize: 10, fontWeight: "900", letterSpacing: 1.5 },
  title: { color: "#F8FAFC", fontSize: 22, fontWeight: "900" },
  card: { gap: 10, padding: 14, backgroundColor: "#0B1728", borderWidth: 1, borderColor: "rgba(34,211,238,0.25)", borderRadius: 10 },
  cardTitle: { color: "#22D3EE", fontWeight: "900", letterSpacing: 1, fontSize: 17 },
  selectedBanner: { minHeight: 56, justifyContent: "center", paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: "#475569", backgroundColor: "#0F172A" },
  selectedBannerOn: { borderColor: "#22C55E", backgroundColor: "rgba(34,197,94,0.16)" },
  selectedBannerText: { color: "#F8FAFC", fontSize: 18, fontWeight: "900" },
  body: { color: "#E2E8F0", fontSize: 17, fontWeight: "700" },
  muted: { color: "#A8B8CC", fontSize: 14, lineHeight: 19 },
  label: { color: "#CBD5E1", fontSize: 11, fontWeight: "800", marginTop: 4 },
  input: { color: "#F8FAFC", fontSize: 16, backgroundColor: "#050B14", borderWidth: 1, borderColor: "rgba(34,211,238,0.25)", borderRadius: 10, padding: 12, minHeight: 56 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 },
  smallInput: { flex: 1, minWidth: 75 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { minHeight: 56, justifyContent: "center", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, borderWidth: 1, borderColor: "#334155", backgroundColor: "#101D30" },
  chipActive: { borderColor: "#22D3EE", backgroundColor: "rgba(34,211,238,0.2)" },
  chipText: { color: "#E2E8F0", fontSize: 14, fontWeight: "700" },
  exerciseChip: { minHeight: 56, justifyContent: "center", padding: 10, borderRadius: 8, borderWidth: 1, borderColor: "#334155", backgroundColor: "#101D30" },
  exerciseEditor: { gap: 8, padding: 10, backgroundColor: "#101D30", borderRadius: 8 },
  hunterRow: { gap: 5, paddingVertical: 10, minHeight: 64, justifyContent: "center", borderBottomWidth: 1, borderBottomColor: "#1E293B" },
  selected: { borderColor: "#22D3EE", borderWidth: 1, borderRadius: 6, paddingHorizontal: 8 },
  primaryButton: { backgroundColor: "#22D3EE", padding: 11, alignItems: "center", justifyContent: "center", borderRadius: 7, flexGrow: 1, minHeight: 56 },
  primaryText: { color: "#06101B", fontSize: 16, fontWeight: "900" },
  secondaryButton: { borderWidth: 1, borderColor: "#22D3EE", padding: 10, borderRadius: 7, alignItems: "center", justifyContent: "center", minHeight: 56 },
  approveButton: { backgroundColor: "#34D399", minHeight: 60, justifyContent: "center", padding: 11, borderRadius: 7, flexGrow: 1, alignItems: "center" },
  adjustButton: { borderWidth: 1, borderColor: "#F59E0B", minHeight: 60, justifyContent: "center", padding: 11, borderRadius: 7, alignItems: "center" },
  adjustText: { color: "#FDE68A", fontSize: 12, fontWeight: "900" },
  buttonText: { color: "#E2E8F0", fontWeight: "900", fontSize: 15 },
  disabled: { opacity: 0.5 },
  workoutCard: { gap: 10, padding: 11, backgroundColor: "#101D30", borderRadius: 8 },
  workoutTitle: { color: "#F8FAFC", fontWeight: "900", fontSize: 17 },
  exerciseRow: { gap: 7, padding: 10, borderWidth: 1, borderColor: "#24364A", borderRadius: 8 },
  reviewCard: { gap: 8, padding: 11, backgroundColor: "#101D30", borderRadius: 8, borderWidth: 1, borderColor: "rgba(251,191,36,0.35)" },
  reviewExerciseRow: { gap: 2, padding: 8, backgroundColor: "#0B1728", borderRadius: 6, borderWidth: 1, borderColor: "#1E293B" },
  reviewSummaryBox: { gap: 8, padding: 10, backgroundColor: "#0F172A", borderRadius: 8, borderWidth: 1, borderColor: "#334155" },
  pendingPill: { color: "#FDE68A", fontSize: 10, fontWeight: "900", backgroundColor: "rgba(251,191,36,0.16)", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  approvedPill: { color: "#34D399", fontSize: 11, fontWeight: "900" },
  adjustPill: { color: "#FBBF24", fontSize: 11, fontWeight: "900" },
  dropInline: { fontSize: 12, fontWeight: "800" },
  statusHeadline: { color: "#67E8F9", fontSize: 12, fontWeight: "900" },
  stepperRow: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
  stepPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: "#334155", backgroundColor: "#0B1728" },
  stepPillReached: { borderColor: "#0891B2", backgroundColor: "rgba(8,145,178,0.22)" },
  stepPillCurrent: { borderColor: "#22D3EE", backgroundColor: "rgba(34,211,238,0.25)" },
  stepText: { color: "#64748B", fontSize: 10, fontWeight: "700" },
  stepTextReached: { color: "#E0F2FE" },
  executedBox: { gap: 8, padding: 10, backgroundColor: "rgba(56,189,248,0.12)", borderWidth: 1, borderColor: "#38BDF8", borderRadius: 8 },
  executedNotice: { color: "#BAE6FD", fontSize: 12, lineHeight: 18 },
  evalResultBox: { gap: 8, padding: 10, borderRadius: 8, borderWidth: 1 },
  evalApprovedBox: { backgroundColor: "rgba(16,185,129,0.12)", borderColor: "#34D399" },
  evalAdjustBox: { gap: 6, padding: 10, borderRadius: 8, borderWidth: 1, backgroundColor: "rgba(245,158,11,0.12)", borderColor: "#F59E0B" },
  rewardSummary: { color: "#34D399", fontSize: 13, fontWeight: "800" },
  link: { color: "#38BDF8", fontWeight: "900", fontSize: 15 },
  linkBtn: { minHeight: 56, justifyContent: "center", paddingHorizontal: 8 },
  notice: { color: "#67E8F9", padding: 10, backgroundColor: "rgba(34,211,238,0.1)", borderRadius: 6 },
  errorBox: { gap: 7, padding: 10, backgroundColor: "rgba(248,113,113,0.12)", borderWidth: 1, borderColor: "#F87171", borderRadius: 6 },
  errorText: { color: "#FCA5A5" },
  reviewNotice: { color: "#FDE68A", fontSize: 12, lineHeight: 18 },
  replaceToggle: { borderWidth: 1, borderColor: "#64748B", backgroundColor: "#0F172A", padding: 12, borderRadius: 10, minHeight: 56, justifyContent: "center" },
  replaceToggleActive: { borderColor: "#22D3EE", backgroundColor: "rgba(34,211,238,0.16)" },
  replaceToggleText: { color: "#E2E8F0", fontWeight: "800", fontSize: 12 },
  sectionRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  sectionBtn: { flexGrow: 1, flexBasis: "30%", minHeight: 60, justifyContent: "center", paddingHorizontal: 8, paddingVertical: 9, borderWidth: 1, borderColor: "#334155", borderRadius: 8, backgroundColor: "#0F172A", alignItems: "center" },
  sectionBtnActive: { backgroundColor: "#164E63", borderColor: "#22D3EE" },
  sectionBtnText: { color: "#CBD5E1", fontSize: 15, fontWeight: "800" },
  sectionBtnTextActive: { color: "#ECFEFF" },
  replaceNotice: { color: "#FDE68A", fontSize: 12, lineHeight: 18 },
  adherenceOk: { color: "#34D399", fontSize: 12, fontWeight: "700", lineHeight: 17 },
  adherenceGone: { color: "#FBBF24", fontSize: 12, fontWeight: "700", lineHeight: 17 },
});
