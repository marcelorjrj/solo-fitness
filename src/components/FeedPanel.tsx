import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { relativeDay, safeDisplayName } from "../services/activities";
import { isMasterEmail, loadBlockedUids, loadPublicProfiles } from "../services/community";
import { createPost, deletePost, FeedPost, loadFeed, loadLikes, toggleLike } from "../services/feed";
import { pickAndUploadPhoto } from "../services/photoUpload";
import { auth } from "../firebaseConfig";

interface Props {
  uid: string;
  displayName: string;
}

/**
 * Feed básico: texto e foto (sem vídeo, sem comentários por enquanto).
 * Posts de pessoas bloqueadas ficam escondidos.
 */
export function FeedPanel({ uid, displayName }: Props) {
  const master = isMasterEmail(auth.currentUser?.email);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [likesByPost, setLikesByPost] = useState<Record<string, string[]>>({});
  const [blockedUids, setBlockedUids] = useState<string[]>([]);
  const [myPhoto, setMyPhoto] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [foto, setFoto] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [likeBusyId, setLikeBusyId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, blocked] = await Promise.all([
        loadFeed(30),
        loadBlockedUids(uid).catch(() => [] as string[]),
      ]);
      setBlockedUids(blocked);
      const visible = list.filter((post) => !blocked.includes(post.uid));
      setPosts(visible);
      const likes = await loadLikes(visible.map((post) => post.id)).catch(() => []);
      const grouped: Record<string, string[]> = {};
      likes.forEach((like) => {
        grouped[like.postId] = [...(grouped[like.postId] ?? []), like.uid];
      });
      setLikesByPost(grouped);
    } catch {
      setError("Não consegui carregar o feed agora. Tente atualizar.");
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    void refresh();
    loadPublicProfiles()
      .then((profiles) => {
        const me = profiles.find((person) => person.uid === uid);
        if (me) setMyPhoto(me.photoURL ?? null);
      })
      .catch(() => undefined);
  }, [refresh, uid]);

  const handlePickPhoto = async () => {
    if (photoBusy) return;
    setPhotoBusy(true);
    setError(null);
    try {
      const url = await pickAndUploadPhoto(uid, "reportPhotos");
      if (url) setFoto(url);
    } catch (photoError) {
      setError(photoError instanceof Error ? photoError.message : "Não consegui abrir a foto.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const handlePublish = async () => {
    if (publishing) return;
    if (!texto.trim() && !foto) {
      setError("Escreva algo ou escolha uma foto para publicar.");
      return;
    }
    setPublishing(true);
    setError(null);
    setNotice(null);
    try {
      await createPost({
        uid,
        displayName,
        authorPhotoURL: myPhoto,
        texto,
        fotoURL: foto,
      });
      setTexto("");
      setFoto(null);
      setNotice("✅ Publicado no feed!");
      await refresh();
    } catch (publishError) {
      setError(
        publishError instanceof Error
          ? publishError.message
          : "Não consegui publicar agora. Tente de novo."
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleLike = async (post: FeedPost) => {
    if (likeBusyId) return;
    const liked = (likesByPost[post.id] ?? []).includes(uid);
    setLikeBusyId(post.id);
    // Atualiza na hora; se falhar, volta.
    setLikesByPost((prev) => ({
      ...prev,
      [post.id]: liked
        ? (prev[post.id] ?? []).filter((entry) => entry !== uid)
        : [...(prev[post.id] ?? []), uid],
    }));
    try {
      await toggleLike(post.id, uid, liked);
    } catch {
      setLikesByPost((prev) => ({
        ...prev,
        [post.id]: liked
          ? [...(prev[post.id] ?? []), uid]
          : (prev[post.id] ?? []).filter((entry) => entry !== uid),
      }));
      setError("Não consegui curtir agora. Tente de novo.");
    } finally {
      setLikeBusyId(null);
    }
  };

  const handleDelete = async (post: FeedPost) => {
    if (confirmDeleteId !== post.id) {
      setConfirmDeleteId(post.id);
      return;
    }
    setConfirmDeleteId(null);
    try {
      await deletePost(post.id);
      setPosts((prev) => prev.filter((entry) => entry.id !== post.id));
      setNotice("Publicação excluída.");
    } catch {
      setError("Não consegui excluir agora. Tente de novo.");
    }
  };

  const visiblePosts = posts.filter((post) => !blockedUids.includes(post.uid));

  return (
    <View style={styles.container}>
      <View style={styles.composer}>
        <Text style={styles.title}>📣 Feed dos caçadores</Text>
        <TextInput
          style={styles.input}
          placeholder="Compartilhe seu treino..."
          placeholderTextColor="#64748B"
          value={texto}
          onChangeText={setTexto}
          multiline
          maxLength={500}
        />
        {!!foto && (
          <View style={styles.previewWrap}>
            <Image source={{ uri: foto }} style={styles.preview} resizeMode="cover" />
            <TouchableOpacity style={styles.removePhotoBtn} onPress={() => setFoto(null)}>
              <Text style={styles.removePhotoText}>✕ Tirar foto</Text>
            </TouchableOpacity>
          </View>
        )}
        <View style={styles.composerRow}>
          <TouchableOpacity
            style={[styles.photoBtn, photoBusy && styles.disabled]}
            disabled={photoBusy}
            onPress={() => void handlePickPhoto()}
          >
            <Text style={styles.photoBtnText}>{photoBusy ? "Abrindo…" : "📷 Foto"}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.publishBtn, publishing && styles.disabled]}
            disabled={publishing}
            onPress={() => void handlePublish()}
          >
            <Text style={styles.publishText}>{publishing ? "Publicando…" : "Publicar"}</Text>
          </TouchableOpacity>
        </View>
        {!!notice && <Text style={styles.notice}>{notice}</Text>}
        {!!error && <Text style={styles.error}>{error}</Text>}
      </View>

      <View style={styles.rowBetween}>
        <Text style={styles.sectionTitle}>Publicações recentes</Text>
        <TouchableOpacity onPress={() => void refresh()} disabled={loading}>
          <Text style={styles.link}>{loading ? "Atualizando…" : "Atualizar"}</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#34D399" />
          <Text style={styles.muted}>Carregando o feed…</Text>
        </View>
      ) : visiblePosts.length === 0 ? (
        <Text style={styles.muted}>
          Ninguém publicou ainda. Seja o primeiro: conte como foi o treino de hoje ou mande uma
          foto! 💪
        </Text>
      ) : (
        visiblePosts.map((post) => {
          const name = safeDisplayName(post.displayName, post.uid);
          const likes = likesByPost[post.id] ?? [];
          const liked = likes.includes(uid);
          const canDelete = post.uid === uid || master;
          return (
            <View key={post.id} style={styles.postCard}>
              <View style={styles.authorRow}>
                {post.authorPhotoURL ? (
                  <Image source={{ uri: post.authorPhotoURL }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatar, styles.avatarFallback]}>
                    <Text style={styles.avatarLetter}>{name.slice(0, 1).toUpperCase()}</Text>
                  </View>
                )}
                <View style={styles.authorInfo}>
                  <Text style={styles.authorName} numberOfLines={1}>
                    {name}
                    {post.uid === uid ? " (Você)" : ""}
                  </Text>
                  <Text style={styles.postDate}>{relativeDay(post.createdAt)}</Text>
                </View>
              </View>
              {!!post.texto && <Text style={styles.postText}>{post.texto}</Text>}
              {!!post.fotoURL && (
                <Image source={{ uri: post.fotoURL }} style={styles.postPhoto} resizeMode="cover" />
              )}
              <View style={styles.postActions}>
                <TouchableOpacity
                  style={[styles.likeBtn, liked && styles.likeBtnActive]}
                  disabled={likeBusyId === post.id}
                  onPress={() => void handleLike(post)}
                >
                  <Text style={[styles.likeText, liked && styles.likeTextActive]}>
                    {liked ? "❤️" : "🤍"} {likes.length > 0 ? likes.length : ""} Curtir
                  </Text>
                </TouchableOpacity>
                {canDelete && (
                  <TouchableOpacity onPress={() => void handleDelete(post)}>
                    <Text style={styles.deleteText}>
                      {confirmDeleteId === post.id ? "Confirmar exclusão?" : "Excluir"}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  composer: {
    backgroundColor: "rgba(6,40,28,0.72)",
    borderColor: "rgba(52,211,153,0.5)",
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  title: { color: "#FFFFFF", fontSize: 19, fontWeight: "900" },
  input: {
    backgroundColor: "rgba(15,23,42,0.85)",
    borderColor: "rgba(52,211,153,0.4)",
    borderWidth: 1,
    borderRadius: 12,
    color: "#FFFFFF",
    fontSize: 15,
    lineHeight: 20,
    padding: 12,
    minHeight: 64,
    textAlignVertical: "top",
  },
  previewWrap: { gap: 8 },
  preview: { width: "100%", height: 220, borderRadius: 14 },
  removePhotoBtn: { alignSelf: "flex-start", paddingVertical: 4 },
  removePhotoText: { color: "#FCA5A5", fontSize: 13, fontWeight: "800" },
  composerRow: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  photoBtn: {
    backgroundColor: "rgba(15,23,42,0.85)",
    borderColor: "rgba(52,211,153,0.55)",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  photoBtnText: { color: "#A7F3D0", fontSize: 15, fontWeight: "900" },
  publishBtn: {
    flexGrow: 1,
    backgroundColor: "#059669",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: "center",
  },
  publishText: { color: "#FFFFFF", fontSize: 15, fontWeight: "900" },
  disabled: { opacity: 0.55 },
  notice: { color: "#6EE7B7", fontSize: 13, fontWeight: "700" },
  error: { color: "#FCA5A5", fontSize: 13, fontWeight: "700", lineHeight: 18 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  sectionTitle: { color: "#A7F3D0", fontSize: 15, fontWeight: "900" },
  link: { color: "#34D399", fontSize: 13, fontWeight: "800" },
  centerBox: { alignItems: "center", gap: 6, paddingVertical: 16 },
  muted: { color: "#94A3B8", fontSize: 14, lineHeight: 20 },
  postCard: {
    backgroundColor: "rgba(15,23,42,0.78)",
    borderColor: "rgba(52,211,153,0.35)",
    borderWidth: 1,
    borderRadius: 16,
    padding: 13,
    gap: 10,
  },
  authorRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarFallback: { backgroundColor: "#065F46", alignItems: "center", justifyContent: "center" },
  avatarLetter: { color: "#ECFDF5", fontWeight: "900", fontSize: 17 },
  authorInfo: { flex: 1, minWidth: 0, gap: 1 },
  authorName: { color: "#FFFFFF", fontSize: 15, fontWeight: "900" },
  postDate: { color: "#94A3B8", fontSize: 12 },
  postText: { color: "#E2E8F0", fontSize: 15, lineHeight: 21 },
  postPhoto: { width: "100%", height: 280, borderRadius: 14 },
  postActions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 14 },
  likeBtn: {
    borderColor: "rgba(52,211,153,0.45)",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  likeBtnActive: { backgroundColor: "rgba(190,24,93,0.28)", borderColor: "rgba(244,114,182,0.65)" },
  likeText: { color: "#CBD5E1", fontSize: 14, fontWeight: "800" },
  likeTextActive: { color: "#FBCFE8" },
  deleteText: { color: "#FCA5A5", fontSize: 13, fontWeight: "800" },
});
