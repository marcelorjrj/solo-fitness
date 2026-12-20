import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { updateProfile } from "firebase/auth";
import { auth } from "../firebaseConfig";
import {
  acceptConnection,
  ChatMessage,
  Connection,
  isMasterEmail,
  loadConnections,
  loadMessages,
  loadPublicProfiles,
  pairIdFor,
  PublicProfile,
  removeConnection,
  requestConnection,
  sendMessage,
  updatePublicProfile,
} from "../services/community";

interface Props {
  uid: string;
  displayName: string;
  regiao: string;
  nivel: number;
}

export function PeoplePanel({ uid, displayName, regiao, nivel }: Props) {
  const master = isMasterEmail(auth.currentUser?.email);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [myName, setMyName] = useState(displayName);
  const [myPhoto, setMyPhoto] = useState("");
  const [chatWith, setChatWith] = useState<PublicProfile | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [people, links] = await Promise.all([loadPublicProfiles(), loadConnections(uid)]);
      setProfiles(people);
      setConnections(links);
      const me = people.find((person) => person.uid === uid);
      if (me) {
        setMyName(me.displayName);
        setMyPhoto(me.photoURL ?? "");
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar as pessoas.");
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const refreshMessages = useCallback(
    async (person: PublicProfile) => {
      try {
        setMessages(await loadMessages(pairIdFor(uid, person.uid)));
      } catch {
        setMessages([]);
      }
    },
    [uid]
  );

  useEffect(() => {
    if (chatWith) void refreshMessages(chatWith);
  }, [chatWith, refreshMessages]);

  const run = async (action: () => Promise<void>, success: string) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(success);
      await refresh();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Não foi possível concluir.");
    } finally {
      setSaving(false);
    }
  };

  const saveMyProfile = () =>
    run(async () => {
      const name = myName.trim() || displayName;
      const photoURL = myPhoto.trim() || null;
      await updatePublicProfile(uid, { displayName: name, photoURL });
      if (auth.currentUser) {
        await updateProfile(auth.currentUser, { displayName: name, photoURL: photoURL ?? undefined }).catch(() => undefined);
      }
    }, "Perfil atualizado.");

  const connectionFor = (otherUid: string) => connections.find((link) => link.pairId === pairIdFor(uid, otherUid));

  const handleSend = async () => {
    if (!chatWith || !draft.trim() || saving) return;
    const text = draft;
    setDraft("");
    try {
      await sendMessage(uid, chatWith.uid, text);
      await refreshMessages(chatWith);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Não foi possível enviar a mensagem.");
      setDraft(text);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#22D3EE" />
        <Text style={styles.muted}>Carregando pessoas…</Text>
      </View>
    );
  }

  const others = profiles.filter((person) => person.uid !== uid);

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>MEU PERFIL {master ? "• MASTER" : ""}</Text>
        <Text style={styles.muted}>
          {regiao} • Nível {nivel}. A foto é só a de perfil, por link de imagem (sem envio de arquivos por enquanto).
        </Text>
        <TextInput style={styles.input} placeholder="Seu nome no app" placeholderTextColor="#64748B" value={myName} onChangeText={setMyName} />
        <TextInput
          style={styles.input}
          placeholder="Link da foto de perfil (opcional)"
          placeholderTextColor="#64748B"
          autoCapitalize="none"
          value={myPhoto}
          onChangeText={setMyPhoto}
        />
        {!!myPhoto.trim() && <Image source={{ uri: myPhoto.trim() }} style={styles.avatar} />}
        <TouchableOpacity style={[styles.primaryButton, saving && styles.disabled]} disabled={saving} onPress={() => void saveMyProfile()}>
          <Text style={styles.primaryText}>Salvar perfil</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>PESSOAS • {others.length}</Text>
          <TouchableOpacity onPress={() => void refresh()}>
            <Text style={styles.link}>Atualizar</Text>
          </TouchableOpacity>
        </View>
        {others.length ? (
          others.map((person) => {
            const link = connectionFor(person.uid);
            const receivedRequest = link?.status === "pending" && link.requestedBy !== uid;
            return (
              <View key={person.uid} style={styles.personRow}>
                {person.photoURL ? (
                  <Image source={{ uri: person.photoURL }} style={styles.avatarSmall} />
                ) : (
                  <View style={[styles.avatarSmall, styles.avatarFallback]}>
                    <Text style={styles.avatarLetter}>{person.displayName.slice(0, 1).toUpperCase()}</Text>
                  </View>
                )}
                <View style={styles.personInfo}>
                  <Text style={styles.body}>{person.displayName}</Text>
                  <Text style={styles.muted}>
                    {person.regiao || "Sem região"} • Nv. {person.nivel}
                    {link?.status === "accepted" ? " • Amigos" : link ? " • Pedido pendente" : ""}
                  </Text>
                </View>
                <View style={styles.actions}>
                  {!link && (
                    <TouchableOpacity style={styles.smallButton} disabled={saving} onPress={() => void run(() => requestConnection(uid, person.uid), `Pedido enviado para ${person.displayName}.`)}>
                      <Text style={styles.smallButtonText}>Adicionar</Text>
                    </TouchableOpacity>
                  )}
                  {receivedRequest && link && (
                    <TouchableOpacity style={styles.smallButton} disabled={saving} onPress={() => void run(() => acceptConnection(link.pairId), `Você e ${person.displayName} agora são amigos.`)}>
                      <Text style={styles.smallButtonText}>Aceitar</Text>
                    </TouchableOpacity>
                  )}
                  {link && (
                    <TouchableOpacity style={styles.ghostButton} disabled={saving} onPress={() => void run(() => removeConnection(link.pairId), "Conexão removida.")}>
                      <Text style={styles.ghostText}>{link.status === "accepted" ? "Desfazer" : receivedRequest ? "Recusar" : "Cancelar"}</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity style={styles.smallButton} onPress={() => setChatWith(chatWith?.uid === person.uid ? null : person)}>
                    <Text style={styles.smallButtonText}>Mensagem</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        ) : (
          <Text style={styles.muted}>Ninguém mais por aqui ainda. Quando outra pessoa entrar no app, ela aparece nesta lista.</Text>
        )}
      </View>

      {chatWith && (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>CONVERSA COM {chatWith.displayName.toUpperCase()}</Text>
            <TouchableOpacity onPress={() => void refreshMessages(chatWith)}>
              <Text style={styles.link}>Atualizar</Text>
            </TouchableOpacity>
          </View>
          {messages.length ? (
            messages.map((message) => (
              <View key={message.id} style={[styles.bubble, message.senderUid === uid ? styles.bubbleMine : styles.bubbleTheirs]}>
                <Text style={styles.body}>{message.text}</Text>
                <Text style={styles.muted}>{new Date(message.createdAt).toLocaleString()}</Text>
              </View>
            ))
          ) : (
            <Text style={styles.muted}>Nenhuma mensagem ainda. Manda a primeira.</Text>
          )}
          <View style={styles.row}>
            <TextInput
              style={[styles.input, styles.messageInput]}
              placeholder="Escreva uma mensagem"
              placeholderTextColor="#64748B"
              value={draft}
              onChangeText={setDraft}
              multiline
            />
            <TouchableOpacity style={[styles.primaryButton, saving && styles.disabled]} disabled={saving} onPress={() => void handleSend()}>
              <Text style={styles.primaryText}>Enviar</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {notice && <Text style={styles.notice}>{notice}</Text>}
      {error && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, paddingBottom: 24 },
  center: { padding: 24, alignItems: "center", gap: 12 },
  card: { gap: 10, padding: 14, backgroundColor: "#0B1728", borderWidth: 1, borderColor: "rgba(34,211,238,0.25)", borderRadius: 10 },
  cardTitle: { color: "#22D3EE", fontWeight: "900", letterSpacing: 1 },
  body: { color: "#E2E8F0", fontSize: 14 },
  muted: { color: "#94A3B8", fontSize: 12, lineHeight: 18 },
  input: { color: "#F8FAFC", backgroundColor: "#050B14", borderWidth: 1, borderColor: "rgba(34,211,238,0.25)", borderRadius: 6, padding: 10 },
  messageInput: { flex: 1, minHeight: 44 },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  primaryButton: { backgroundColor: "#22D3EE", padding: 11, alignItems: "center", justifyContent: "center", borderRadius: 7 },
  primaryText: { color: "#06101B", fontSize: 12, fontWeight: "900" },
  smallButton: { borderWidth: 1, borderColor: "#22D3EE", paddingHorizontal: 10, paddingVertical: 7, borderRadius: 7 },
  smallButtonText: { color: "#67E8F9", fontWeight: "800", fontSize: 12 },
  ghostButton: { paddingHorizontal: 8, paddingVertical: 7 },
  ghostText: { color: "#94A3B8", fontWeight: "700", fontSize: 12 },
  disabled: { opacity: 0.5 },
  avatar: { width: 72, height: 72, borderRadius: 36 },
  avatarSmall: { width: 42, height: 42, borderRadius: 21 },
  avatarFallback: { backgroundColor: "#164E63", alignItems: "center", justifyContent: "center" },
  avatarLetter: { color: "#ECFEFF", fontWeight: "900", fontSize: 16 },
  personRow: { flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "#1E293B", flexWrap: "wrap" },
  personInfo: { flex: 1, minWidth: 130, gap: 2 },
  actions: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  bubble: { gap: 2, padding: 10, borderRadius: 8, maxWidth: "92%" },
  bubbleMine: { alignSelf: "flex-end", backgroundColor: "rgba(34,211,238,0.16)" },
  bubbleTheirs: { alignSelf: "flex-start", backgroundColor: "#101D30" },
  link: { color: "#38BDF8", fontWeight: "800", fontSize: 12 },
  notice: { color: "#67E8F9", padding: 10, backgroundColor: "rgba(34,211,238,0.1)", borderRadius: 6 },
  errorText: { color: "#FCA5A5", fontSize: 12 },
});
