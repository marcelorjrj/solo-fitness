import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import {
  Activity,
  activityIcon,
  loadRecentActivities,
  relativeDay,
  safeDisplayName,
} from "../services/activities";
import { HunterSprite, PublicAvatarLook } from "./HunterSprite";
import { reportUser } from "../services/community";

export interface ProfileSummary {
  uid: string;
  displayName: string;
  photoURL?: string | null;
  nivel?: number;
  regiao?: string;
  professorVerificado?: boolean;
  premium?: boolean;
  /** E-mail privado, preenchido só quando quem vê é o master. */
  masterEmail?: string | null;
  /** Avatar público da pessoa (sexo, aura, raridades equipadas). */
  avatar?: PublicAvatarLook | null;
}

interface Props {
  profile: ProfileSummary | null;
  onClose: () => void;
  /** Ação opcional embaixo (ex.: Adicionar / Amigos), montada por quem chama. */
  footer?: React.ReactNode;
  /** Quem está vendo o perfil; libera "Pedir conferência do XP" (nunca no próprio perfil). */
  viewerUid?: string;
}

/**
 * Popup do perfil: avatar do caçador, nome, nível, região, selos
 * e as últimas 3 atividades. E-mail só aparece para o master.
 */
export function ProfileActivityModal({ profile, onClose, footer, viewerUid }: Props) {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmReport, setConfirmReport] = useState(false);
  const [reportSent, setReportSent] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    setLoading(true);
    setErro(null);
    setActivities([]);
    setConfirmReport(false);
    setReportSent(false);
    loadRecentActivities(profile.uid, 3)
      .then((list) => {
        if (!cancelled) setActivities(list);
      })
      .catch(() => {
        if (!cancelled) setErro("Não consegui carregar as atividades agora.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profile]);

  if (!profile) return null;
  const name = safeDisplayName(profile.displayName, profile.uid);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              Perfil do caçador
            </Text>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeText}>✕ Fechar</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.profileRow}>
              <View style={styles.spriteBox}>
                <HunterSprite look={profile.avatar} size={92} />
              </View>
              <View style={styles.profileInfo}>
                <Text style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.meta}>
                  {profile.nivel ? `Nível ${profile.nivel}` : "Caçador"}
                  {profile.regiao ? ` • ${profile.regiao}` : ""}
                </Text>
                {!!profile.masterEmail && (
                  <Text style={styles.meta} numberOfLines={1}>📧 {profile.masterEmail}</Text>
                )}
                {(profile.premium || profile.professorVerificado) && (
                  <Text style={styles.badges}>
                    {profile.premium ? "⭐ Premium" : ""}
                    {profile.premium && profile.professorVerificado ? " • " : ""}
                    {profile.professorVerificado ? "✅ Professor verificado" : ""}
                  </Text>
                )}
              </View>
            </View>

            <Text style={styles.sectionTitle}>Últimas atividades</Text>
            {loading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator color="#34D399" />
                <Text style={styles.muted}>Carregando atividades…</Text>
              </View>
            ) : erro ? (
              <Text style={styles.muted}>{erro}</Text>
            ) : activities.length === 0 ? (
              <Text style={styles.muted}>Nenhuma atividade registrada ainda.</Text>
            ) : (
              activities.map((activity) => (
                <View key={activity.id} style={styles.activityRow}>
                  <View style={styles.activityIcon}>
                    <Text style={styles.activityIconText}>{activityIcon(activity.tipo)}</Text>
                  </View>
                  <View style={styles.activityTexts}>
                    <Text style={styles.activityTitle} numberOfLines={2}>
                      {activity.titulo}
                    </Text>
                    {!!activity.detalhe && (
                      <Text style={styles.activityDetail} numberOfLines={2}>
                        {activity.detalhe}
                      </Text>
                    )}
                    <Text style={styles.activityMeta}>
                      {relativeDay(activity.createdAt)}
                      {activity.verificado ? " • ✅ Com foto" : ""}
                    </Text>
                  </View>
                  {!!activity.xp && <Text style={styles.activityXp}>+{activity.xp} XP</Text>}
                </View>
              ))
            )}

            {viewerUid && viewerUid !== profile.uid &&
              (reportSent ? (
                <Text style={styles.reportSent}>
                  Pedido de conferência do XP enviado. ✓
                </Text>
              ) : (
                <TouchableOpacity
                  style={styles.reportBtn}
                  disabled={reportBusy}
                  accessibilityLabel="Pedir conferência do XP deste caçador"
                  onPress={() => {
                    if (!confirmReport) {
                      setConfirmReport(true);
                      return;
                    }
                    setReportBusy(true);
                    reportUser(
                      viewerUid,
                      profile.uid,
                      "Conferência de XP solicitada.",
                      null,
                      [],
                      { kind: "conferencia_xp" }
                    )
                      .then(() => setReportSent(true))
                      .catch(() => setErro("Não consegui enviar o pedido agora."))
                      .finally(() => setReportBusy(false));
                  }}
                >
                  <Text style={styles.reportBtnText}>
                    {reportBusy
                      ? "Enviando…"
                      : confirmReport
                        ? "Confirmar pedido de conferência do XP?"
                        : "🔎 Pedir conferência do XP"}
                  </Text>
                </TouchableOpacity>
              ))}

            {footer}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(2, 6, 17, 0.78)",
    justifyContent: "flex-end",
    padding: 10,
  },
  sheet: {
    backgroundColor: "#0B1F17",
    borderColor: "rgba(52,211,153,0.55)",
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
    maxHeight: "92%",
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
  },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  sheetTitle: { color: "#A7F3D0", fontSize: 14, fontWeight: "900", letterSpacing: 0.6, flex: 1, minWidth: 0 },
  closeBtn: { backgroundColor: "#065F46", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 8, minHeight: 48, justifyContent: "center" },
  closeText: { color: "#ECFDF5", fontSize: 13, fontWeight: "900" },
  content: { gap: 10, paddingBottom: 4 },
  profileRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  spriteBox: { flexShrink: 0, alignItems: "center", justifyContent: "center" },
  profileInfo: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: "#FFFFFF", fontSize: 20, fontWeight: "900" },
  meta: { color: "#CBD5E1", fontSize: 13, lineHeight: 17 },
  badges: { color: "#FDE68A", fontSize: 13, fontWeight: "800", lineHeight: 17 },
  sectionTitle: { color: "#6EE7B7", fontSize: 14, fontWeight: "900", letterSpacing: 0.5, marginTop: 4 },
  centerBox: { alignItems: "center", gap: 6, paddingVertical: 12 },
  muted: { color: "#94A3B8", fontSize: 13, lineHeight: 18 },
  activityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    backgroundColor: "rgba(15,23,42,0.72)",
    borderColor: "rgba(52,211,153,0.35)",
    borderWidth: 1,
    borderRadius: 13,
    padding: 11,
  },
  activityIcon: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: "rgba(6,95,70,0.75)",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  activityIconText: { fontSize: 23 },
  activityTexts: { flex: 1, minWidth: 0, gap: 1 },
  activityTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "800", lineHeight: 19 },
  activityDetail: { color: "#CBD5E1", fontSize: 12, lineHeight: 16 },
  activityMeta: { color: "#94A3B8", fontSize: 12, lineHeight: 16 },
  activityXp: { color: "#FBBF24", fontSize: 14, fontWeight: "900", flexShrink: 0 },
  reportBtn: {
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(248,113,113,0.65)",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  reportBtnText: { color: "#FCA5A5", fontSize: 13, fontWeight: "900" },
  reportSent: { color: "#6EE7B7", fontSize: 13, fontWeight: "800", lineHeight: 18 },
});
