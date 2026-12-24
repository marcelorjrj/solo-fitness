import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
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

export interface ProfileSummary {
  uid: string;
  displayName: string;
  photoURL?: string | null;
  nivel?: number;
  regiao?: string;
  professorVerificado?: boolean;
  premium?: boolean;
}

interface Props {
  profile: ProfileSummary | null;
  onClose: () => void;
  /** Ação opcional embaixo (ex.: Adicionar / Amigos), montada por quem chama. */
  footer?: React.ReactNode;
}

/**
 * Popup do perfil: foto, nome, nível, região, selos e as últimas 3
 * atividades. Nunca mostra e-mail.
 */
export function ProfileActivityModal({ profile, onClose, footer }: Props) {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    setLoading(true);
    setErro(null);
    setActivities([]);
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
              {profile.photoURL ? (
                <Image source={{ uri: profile.photoURL }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Text style={styles.avatarLetter}>{name.slice(0, 1).toUpperCase()}</Text>
                </View>
              )}
              <View style={styles.profileInfo}>
                <Text style={styles.name} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.meta}>
                  {profile.nivel ? `Nível ${profile.nivel}` : "Caçador"}
                  {profile.regiao ? ` • ${profile.regiao}` : ""}
                </Text>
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
                      {activity.verificado ? " • ✅ Treino verificado" : ""}
                    </Text>
                  </View>
                  {!!activity.xp && <Text style={styles.activityXp}>+{activity.xp} XP</Text>}
                </View>
              ))
            )}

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
  closeBtn: { backgroundColor: "#065F46", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 8 },
  closeText: { color: "#ECFDF5", fontSize: 13, fontWeight: "900" },
  content: { gap: 10, paddingBottom: 4 },
  profileRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 64, height: 64, borderRadius: 32 },
  avatarFallback: { backgroundColor: "#065F46", alignItems: "center", justifyContent: "center" },
  avatarLetter: { color: "#ECFDF5", fontWeight: "900", fontSize: 26 },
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
});
