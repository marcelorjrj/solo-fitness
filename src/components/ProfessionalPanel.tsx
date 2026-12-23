import React, { useCallback, useEffect, useState } from "react";
import { Image, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { GuildDoc, loadGuilds, loadMyMemberships } from "../services/community";
import { pickAndUploadPhoto } from "../services/photoUpload";
import {
  formatCnpj,
  loadPendingProfessionalRequests,
  ProfessionalProfile,
  ProfessionalType,
  reviewProfessionalRequest,
  submitProfessionalRequest,
  UFS,
} from "../services/professional";
import { CoachPanel } from "./CoachPanel";
import { HunterPrescriptionItem } from "../services/prescribedWorkout";

interface ProfessionalPanelProps {
  uid: string;
  displayName: string;
  isMaster: boolean;
  profile: ProfessionalProfile | null;
  canOpenWorkspace: boolean;
  onOpenWorkspace: () => void;
}

/**
 * Card "Sou professor ou academia": formulário de verificação (CREF/CNPJ +
 * foto do documento, privada) e, para o master, a fila de aprovação.
 */
export function ProfessionalPanel({
  uid,
  displayName,
  isMaster,
  profile,
  canOpenWorkspace,
  onOpenWorkspace,
}: ProfessionalPanelProps) {
  const [open, setOpen] = useState(false);
  const [tipo, setTipo] = useState<ProfessionalType>("professor");
  const [nome, setNome] = useState(displayName);
  const [cref, setCref] = useState("");
  const [uf, setUf] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [guildId, setGuildId] = useState<string | undefined>(undefined);
  const [myGuilds, setMyGuilds] = useState<GuildDoc[]>([]);
  const [docPhoto, setDocPhoto] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<ProfessionalProfile[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const loadPending = useCallback(async () => {
    if (!isMaster) return;
    setPending(await loadPendingProfessionalRequests().catch(() => []));
  }, [isMaster]);

  useEffect(() => {
    void loadPending();
  }, [loadPending]);

  useEffect(() => {
    if (!open || tipo !== "academia") return;
    void (async () => {
      const [guilds, mine] = await Promise.all([
        loadGuilds().catch(() => [] as GuildDoc[]),
        loadMyMemberships(uid).catch(() => []),
      ]);
      setMyGuilds(
        guilds.filter(
          (guild) =>
            guild.kind === "academia" &&
            (guild.ownerUid === uid ||
              mine.some(
                (member) =>
                  member.guildId === guild.guildId &&
                  member.status === "active" &&
                  member.role === "owner"
              ))
        )
      );
    })();
  }, [open, tipo, uid]);

  const handlePhoto = async () => {
    setError(null);
    try {
      const url = await pickAndUploadPhoto(uid, "reportPhotos");
      if (url) setDocPhoto(url);
    } catch (photoError) {
      setError(photoError instanceof Error ? photoError.message : "Não consegui abrir a foto.");
    }
  };

  const handleSubmit = async () => {
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      await submitProfessionalRequest(uid, {
        tipo,
        nome,
        cref,
        uf,
        cnpj,
        guildId,
        docPhotoURL: docPhoto ?? undefined,
      });
      setNotice("Pedido enviado! O master confere seu documento e libera aqui no app.");
      setDocPhoto(null);
      void loadPending();
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "Não foi possível enviar o pedido."
      );
    } finally {
      setSending(false);
    }
  };

  const handleReview = async (request: ProfessionalProfile, approve: boolean) => {
    setSending(true);
    setError(null);
    try {
      await reviewProfessionalRequest(request, approve, reasons[request.uid] ?? "", uid);
      setNotice(
        approve
          ? `${request.nome} verificado(a) ✅`
          : `Pedido de ${request.nome} recusado. A pessoa vê o motivo e pode reenviar.`
      );
      await loadPending();
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : "Não foi possível revisar.");
    } finally {
      setSending(false);
    }
  };

  const statusLine = profile
    ? profile.status === "verified"
      ? profile.tipo === "professor"
        ? "✅ Professor verificado (CREF conferido pelo master)"
        : "🏢 Academia verificada (CNPJ conferido pelo master)"
      : profile.status === "pending"
        ? "⏳ Pedido aguardando a conferência do master."
        : `❌ Pedido recusado${profile.rejectionReason ? `: ${profile.rejectionReason}` : ""}. Confira e envie de novo.`
    : null;

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>💼 SOU PROFESSOR OU ACADEMIA</Text>
      <Text style={styles.body}>
        Professor confirma o CREF; academia confirma o CNPJ. O documento fica privado, só o
        master vê. Depois de aprovado, aparece o selo de verificado.
      </Text>
      {statusLine && <Text style={styles.status}>{statusLine}</Text>}

      {canOpenWorkspace && (
        <TouchableOpacity style={styles.primaryBtn} onPress={onOpenWorkspace}>
          <Text style={styles.primaryText}>💼 Abrir Modo Profissional</Text>
          <Text style={styles.primaryHint}>Prescrever, avaliar e ver seus alunos</Text>
        </TouchableOpacity>
      )}

      {(!profile || profile.status === "rejected") && (
        <TouchableOpacity style={styles.ghostBtn} onPress={() => setOpen((value) => !value)}>
          <Text style={styles.ghostText}>
            {open
              ? "Fechar formulário"
              : profile?.status === "rejected"
                ? "Enviar de novo"
                : "Pedir verificação"}
          </Text>
        </TouchableOpacity>
      )}

      {open && (
        <View style={styles.form}>
          <View style={styles.row}>
            <TouchableOpacity
              style={[styles.choice, tipo === "professor" && styles.choiceActive]}
              onPress={() => setTipo("professor")}
            >
              <Text style={styles.choiceText}>🎓 Sou professor</Text>
              <Text style={styles.choiceHint}>Tenho CREF (personal também)</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.choice, tipo === "academia" && styles.choiceActive]}
              onPress={() => setTipo("academia")}
            >
              <Text style={styles.choiceText}>🏢 Sou academia</Text>
              <Text style={styles.choiceHint}>Tenho CNPJ</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>{tipo === "professor" ? "Seu nome completo" : "Nome da academia"}</Text>
          <TextInput
            style={styles.input}
            placeholder={tipo === "professor" ? "Ex.: Maria Silva" : "Ex.: Academia Força Total"}
            placeholderTextColor="#64748B"
            value={nome}
            onChangeText={setNome}
          />

          {tipo === "professor" ? (
            <>
              <Text style={styles.label}>Número do CREF (só números)</Text>
              <TextInput
                style={styles.input}
                placeholder="Ex.: 123456"
                placeholderTextColor="#64748B"
                keyboardType="number-pad"
                value={cref}
                onChangeText={setCref}
              />
              <Text style={styles.label}>Estado do CREF{uf ? `: ${uf}` : ""}</Text>
              <View style={styles.chips}>
                {UFS.map((item) => (
                  <TouchableOpacity
                    key={item}
                    style={[styles.chip, uf === item && styles.chipActive]}
                    onPress={() => setUf(item)}
                  >
                    <Text style={styles.chipText}>{item}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : (
            <>
              <Text style={styles.label}>CNPJ da academia</Text>
              <TextInput
                style={styles.input}
                placeholder="Ex.: 12.345.678/0001-90"
                placeholderTextColor="#64748B"
                keyboardType="number-pad"
                value={cnpj}
                onChangeText={setCnpj}
              />
              {myGuilds.length > 0 && (
                <>
                  <Text style={styles.label}>Ligar a qual guilda sua? (opcional)</Text>
                  <View style={styles.chips}>
                    {myGuilds.map((guild) => (
                      <TouchableOpacity
                        key={guild.guildId}
                        style={[styles.chipWide, guildId === guild.guildId && styles.chipActive]}
                        onPress={() => setGuildId(guildId === guild.guildId ? undefined : guild.guildId)}
                      >
                        <Text style={styles.chipText}>{guild.nome}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}
            </>
          )}

          <TouchableOpacity style={styles.photoBtn} onPress={() => void handlePhoto()}>
            <Text style={styles.photoText}>
              {docPhoto
                ? "✅ Foto do documento anexada (toque para trocar)"
                : tipo === "professor"
                  ? "📷 Anexar foto da carteirinha do CREF"
                  : "📷 Anexar foto da fachada ou do alvará"}
            </Text>
          </TouchableOpacity>
          {docPhoto && <Image source={{ uri: docPhoto }} style={styles.docPhoto} />}
          <Text style={styles.muted}>A foto e o número ficam privados: só você e o master veem.</Text>

          <TouchableOpacity
            style={[styles.primaryBtn, sending && styles.disabled]}
            disabled={sending}
            onPress={() => void handleSubmit()}
          >
            <Text style={styles.primaryText}>{sending ? "Enviando…" : "Enviar para verificação"}</Text>
          </TouchableOpacity>
        </View>
      )}

      {notice && <Text style={styles.notice}>{notice}</Text>}
      {error && <Text style={styles.error}>{error}</Text>}

      {isMaster && (
        <View style={styles.form}>
          <Text style={styles.cardTitle}>💼 VERIFICAÇÕES PROFISSIONAIS • {pending.length}</Text>
          {pending.length === 0 ? (
            <Text style={styles.muted}>Nenhum pedido aguardando.</Text>
          ) : (
            pending.map((request) => (
              <View key={request.uid} style={styles.requestCard}>
                <Text style={styles.body}>
                  {request.tipo === "professor" ? "🎓" : "🏢"} {request.nome}
                </Text>
                <Text style={styles.muted}>
                  {request.tipo === "professor"
                    ? `CREF ${request.cref ?? "?"} / ${request.uf ?? "?"} — confira no site do CREF-${request.uf ?? ""}`
                    : `CNPJ ${request.cnpj ? formatCnpj(request.cnpj) : "?"}${request.guildId ? ` • guilda ${request.guildId}` : ""}`}
                </Text>
                <Text style={styles.muted}>
                  Pedido em {new Date(request.createdAt).toLocaleString()}
                </Text>
                {request.docPhotoURL && (
                  <Image source={{ uri: request.docPhotoURL }} style={styles.docPhoto} />
                )}
                <TextInput
                  style={styles.input}
                  placeholder="Motivo (só se for recusar)"
                  placeholderTextColor="#64748B"
                  value={reasons[request.uid] ?? ""}
                  onChangeText={(text) => setReasons((current) => ({ ...current, [request.uid]: text }))}
                />
                <View style={styles.row}>
                  <TouchableOpacity
                    style={[styles.approveBtn, sending && styles.disabled]}
                    disabled={sending}
                    onPress={() => void handleReview(request, true)}
                  >
                    <Text style={styles.primaryText}>✅ Aprovar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.rejectBtn, sending && styles.disabled]}
                    disabled={sending}
                    onPress={() => void handleReview(request, false)}
                  >
                    <Text style={styles.rejectText}>Recusar</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </View>
      )}
    </View>
  );
}

interface ProfessionalWorkspaceProps {
  uid: string;
  displayName: string;
  guilds: GuildDoc[];
  onBack: () => void;
  onSyncPrescriptions?: (items: HunterPrescriptionItem[]) => Promise<void> | void;
  onViewInventory?: () => void;
}

/** Tela de trabalho do profissional: sem avatar/jogo, direto ao ponto. */
export function ProfessionalWorkspace({
  uid,
  displayName,
  guilds,
  onBack,
  onSyncPrescriptions,
  onViewInventory,
}: ProfessionalWorkspaceProps) {
  const [guildId, setGuildId] = useState<string | null>(guilds[0]?.guildId ?? null);
  const [pendingCount, setPendingCount] = useState(0);
  const selected = guilds.find((guild) => guild.guildId === guildId) ?? guilds[0] ?? null;

  useEffect(() => {
    if (!guildId && guilds[0]) setGuildId(guilds[0].guildId);
  }, [guildId, guilds]);

  return (
    <View style={styles.workspace}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>💼 PAINEL DO PROFISSIONAL</Text>
        <Text style={styles.body}>
          {selected
            ? `Trabalhando em: ${selected.nome}${selected.verificationStatus === "verified" ? " • 🏢 Academia verificada" : " • aguardando verificação"}`
            : "Você ainda não é dono/professor de uma academia. Entre numa guilda academia ou crie a sua na aba Guilda."}
        </Text>
        <Text style={styles.muted}>
          Avaliações aguardando: {pendingCount} • Suas guildas de trabalho: {guilds.length}
        </Text>
        {guilds.length > 1 && (
          <View style={styles.chips}>
            {guilds.map((guild) => (
              <TouchableOpacity
                key={guild.guildId}
                style={[styles.chipWide, selected?.guildId === guild.guildId && styles.chipActive]}
                onPress={() => setGuildId(guild.guildId)}
              >
                <Text style={styles.chipText}>{guild.nome}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <TouchableOpacity style={styles.ghostBtn} onPress={onBack}>
          <Text style={styles.ghostText}>← Voltar ao modo Caçador</Text>
        </TouchableOpacity>
      </View>

      {selected && (
        <CoachPanel
          key={selected.guildId}
          uid={uid}
          displayName={displayName}
          forcedGuildId={selected.guildId}
          onPendingReviewsChange={setPendingCount}
          onSyncPrescriptions={onSyncPrescriptions}
          onViewInventory={onViewInventory}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#0F172A",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 10,
    padding: 13,
    gap: 9,
  },
  workspace: { gap: 12 },
  cardTitle: { color: "#67E8F9", fontSize: 14, fontWeight: "900", letterSpacing: 0.5 },
  body: { color: "#E2E8F0", fontSize: 14, lineHeight: 20 },
  muted: { color: "#94A3B8", fontSize: 12, lineHeight: 17 },
  status: { color: "#FBBF24", fontSize: 14, fontWeight: "800", lineHeight: 20 },
  label: { color: "#CBD5E1", fontSize: 13, fontWeight: "800" },
  form: { gap: 9 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: {
    flexGrow: 1,
    flexBasis: 140,
    backgroundColor: "#0B2A3A",
    borderColor: "#164E63",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 3,
  },
  choiceActive: { borderColor: "#22D3EE", backgroundColor: "#164E63" },
  choiceText: { color: "#ECFEFF", fontSize: 15, fontWeight: "900" },
  choiceHint: { color: "#A5F3FC", fontSize: 12 },
  input: {
    backgroundColor: "#050B14",
    borderWidth: 1,
    borderColor: "#334155",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: "#FFFFFF",
    fontSize: 15,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    backgroundColor: "#0B2A3A",
    borderColor: "#164E63",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  chipWide: {
    backgroundColor: "#0B2A3A",
    borderColor: "#164E63",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  chipActive: { borderColor: "#22D3EE", backgroundColor: "#164E63" },
  chipText: { color: "#ECFEFF", fontSize: 13, fontWeight: "800" },
  photoBtn: {
    borderWidth: 1,
    borderColor: "#22D3EE",
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  photoText: { color: "#67E8F9", fontSize: 14, fontWeight: "900", textAlign: "center" },
  docPhoto: { width: "100%", height: 220, borderRadius: 10, resizeMode: "contain", backgroundColor: "#050B14" },
  primaryBtn: {
    backgroundColor: "#2563EB",
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: "center",
    gap: 2,
    flexGrow: 1,
  },
  primaryText: { color: "#FFFFFF", fontSize: 15, fontWeight: "900" },
  primaryHint: { color: "#BFDBFE", fontSize: 12, fontWeight: "700" },
  approveBtn: {
    backgroundColor: "#059669",
    borderRadius: 10,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: "center",
    flexGrow: 1,
  },
  rejectBtn: {
    borderWidth: 1,
    borderColor: "#DC2626",
    borderRadius: 10,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: "center",
    flexGrow: 1,
  },
  rejectText: { color: "#FCA5A5", fontSize: 15, fontWeight: "900" },
  ghostBtn: { paddingVertical: 10, alignItems: "center" },
  ghostText: { color: "#67E8F9", fontSize: 14, fontWeight: "800", textDecorationLine: "underline" },
  notice: { color: "#67E8F9", fontSize: 13, lineHeight: 18 },
  error: { color: "#FCA5A5", fontSize: 13, lineHeight: 18 },
  disabled: { opacity: 0.5 },
  requestCard: {
    backgroundColor: "#0B1728",
    borderColor: "#26364A",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 8,
  },
});
