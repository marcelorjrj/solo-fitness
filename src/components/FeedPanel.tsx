import React, { useCallback, useEffect, useRef, useState } from "react";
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
import { isMasterEmail, loadBlockedUids, loadPublicProfiles, reportUser } from "../services/community";
import {
  createComment,
  createPost,
  deleteComment,
  deletePost,
  FeedPost,
  loadComments,
  loadFeed,
  loadLikes,
  PostComment,
  toggleLike,
} from "../services/feed";
import { pickAndUploadPhoto } from "../services/photoUpload";
import { auth } from "../firebaseConfig";

interface Props {
  uid: string;
  displayName: string;
}

/**
 * Feed básico: texto, foto e comentários (sem vídeo).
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
  const [openCommentsId, setOpenCommentsId] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, PostComment[]>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentsLoadingId, setCommentsLoadingId] = useState<string | null>(null);
  const [commentBusy, setCommentBusy] = useState(false);
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<string | null>(null);
  const [confirmReportPostId, setConfirmReportPostId] = useState<string | null>(null);
  const [reportedPostIds, setReportedPostIds] = useState<string[]>([]);
  const composerRef = useRef<any>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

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

  const toggleComments = async (post: FeedPost) => {
    if (openCommentsId === post.id) {
      setOpenCommentsId(null);
      return;
    }
    setOpenCommentsId(post.id);
    if (commentsByPost[post.id]) return;
    setCommentsLoadingId(post.id);
    try {
      const list = await loadComments(post.id);
      setCommentsByPost((prev) => ({
        ...prev,
        [post.id]: list.filter((comment) => !blockedUids.includes(comment.uid)),
      }));
    } catch {
      setError("Não consegui carregar os comentários agora. Tente de novo.");
    } finally {
      setCommentsLoadingId(null);
    }
  };

  const handleComment = async (post: FeedPost) => {
    const textoComentario = (commentDrafts[post.id] ?? "").trim();
    if (!textoComentario || commentBusy) return;
    setCommentBusy(true);
    setError(null);
    try {
      await createComment({ postId: post.id, uid, displayName, texto: textoComentario });
      setCommentDrafts((prev) => ({ ...prev, [post.id]: "" }));
      const list = await loadComments(post.id).catch(() => commentsByPost[post.id] ?? []);
      setCommentsByPost((prev) => ({
        ...prev,
        [post.id]: list.filter((comment) => !blockedUids.includes(comment.uid)),
      }));
    } catch (commentError) {
      setError(
        commentError instanceof Error ? commentError.message : "Não consegui comentar agora."
      );
    } finally {
      setCommentBusy(false);
    }
  };

  const handleDeleteComment = async (post: FeedPost, comment: PostComment) => {
    if (confirmDeleteCommentId !== comment.id) {
      setConfirmDeleteCommentId(comment.id);
      return;
    }
    setConfirmDeleteCommentId(null);
    try {
      await deleteComment(comment.id);
      setCommentsByPost((prev) => ({
        ...prev,
        [post.id]: (prev[post.id] ?? []).filter((entry) => entry.id !== comment.id),
      }));
      setNotice("Comentário excluído.");
    } catch {
      setError("Não consegui excluir o comentário agora.");
    }
  };

  const handleReportPost = async (post: FeedPost) => {
    if (confirmReportPostId !== post.id) {
      setConfirmReportPostId(post.id);
      return;
    }
    setConfirmReportPostId(null);
    try {
      await reportUser(uid, post.uid, "Denúncia de publicação do feed.", null, [], {
        postId: post.id,
        kind: "post",
      });
      setReportedPostIds((prev) => [...prev, post.id]);
      setNotice("Denúncia enviada. O master vai conferir.");
    } catch {
      setError("Não consegui enviar a denúncia agora. Tente de novo.");
    }
  };

  const visiblePosts = posts.filter((post) => !blockedUids.includes(post.uid));

  return (
    <View style={styles.container}>
      <View style={styles.composer}>
        <TextInput
          ref={composerRef}
          style={[styles.input, (composerOpen || !!texto || !!foto) && styles.inputOpen]}
          placeholder="Compartilhe seu treino..."
          placeholderTextColor="#94A3B8"
          value={texto}
          onChangeText={setTexto}
          onFocus={() => setComposerOpen(true)}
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
            accessibilityRole="button"
            accessibilityLabel="Adicionar foto"
          >
            <Text style={styles.photoBtnText}>{photoBusy ? "…" : "📷"}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.publishBtn, publishing && styles.disabled]}
            disabled={publishing}
            onPress={() => void handlePublish()}
          >
            <Text style={styles.publishText}>{publishing ? "Publicando…" : "＋ PUBLICAR"}</Text>
          </TouchableOpacity>
        </View>
        {!!notice && <Text style={styles.notice}>{notice}</Text>}
        {!!error && <Text style={styles.error}>{error}</Text>}
      </View>

      <View style={styles.rowBetween}>
        <Text style={styles.sectionTitle}>Publicações</Text>
        <TouchableOpacity style={styles.refreshBtn} onPress={() => void refresh()} disabled={loading}>
          <Text style={styles.link}>{loading ? "Atualizando…" : "↻ Atualizar"}</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#34D399" size="large" />
          <Text style={styles.muted}>Carregando…</Text>
        </View>
      ) : visiblePosts.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>Seja o primeiro a postar! 💪</Text>
          <TouchableOpacity
            style={styles.publishBtn}
            onPress={() => {
              setComposerOpen(true);
              composerRef.current?.focus();
            }}
          >
            <Text style={styles.publishText}>✍️ Escrever meu treino</Text>
          </TouchableOpacity>
        </View>
      ) : (
        visiblePosts.map((post) => {
          const name = safeDisplayName(post.displayName, post.uid);
          const likes = likesByPost[post.id] ?? [];
          const liked = likes.includes(uid);
          const canDelete = post.uid === uid || master;
          const menuOpen = openMenuId === post.id;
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
                <TouchableOpacity
                  style={styles.menuBtn}
                  onPress={() => setOpenMenuId(menuOpen ? null : post.id)}
                  accessibilityRole="button"
                  accessibilityLabel={menuOpen ? "Fechar opções da publicação" : "Opções da publicação: denunciar ou excluir"}
                >
                  <Text style={styles.menuBtnText}>•••</Text>
                </TouchableOpacity>
              </View>
              {!!post.texto && <Text style={styles.postText}>{post.texto}</Text>}
              {!!post.fotoURL && (
                <Image source={{ uri: post.fotoURL }} style={styles.postPhoto} resizeMode="cover" />
              )}
              <View style={styles.postActions}>
                <TouchableOpacity
                  style={[styles.actionBtn, liked && styles.likeBtnActive]}
                  disabled={likeBusyId === post.id}
                  onPress={() => void handleLike(post)}
                >
                  <Text style={[styles.actionText, liked && styles.likeTextActive]}>
                    {liked ? "❤️" : "🤍"} {likes.length > 0 ? likes.length : "Curtir"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtn}
                  accessibilityLabel={openCommentsId === post.id ? "Fechar comentários" : "Abrir comentários"}
                  onPress={() => void toggleComments(post)}
                >
                  <Text style={styles.actionText}>
                    💬 {commentsByPost[post.id] ? commentsByPost[post.id].length : "Comentar"}
                    {openCommentsId === post.id ? " ▲" : ""}
                  </Text>
                </TouchableOpacity>
              </View>
              {menuOpen && (
                <View style={styles.menuBox}>
                  {post.uid !== uid &&
                    (reportedPostIds.includes(post.id) ? (
                      <Text style={styles.reportedText}>Denúncia enviada ✓ O master vai conferir.</Text>
                    ) : (
                      <>
                        <TouchableOpacity
                          style={styles.menuItem}
                          onPress={() => void handleReportPost(post)}
                        >
                          <Text style={styles.deleteText}>
                            {confirmReportPostId === post.id
                              ? "Confirmar denúncia? Toque de novo"
                              : "🚨 Denunciar publicação"}
                          </Text>
                        </TouchableOpacity>
                        {confirmReportPostId === post.id && (
                          <Text style={styles.muted}>O master recebe a denúncia e confere a publicação.</Text>
                        )}
                      </>
                    ))}
                  {canDelete && (
                    <>
                      <TouchableOpacity
                        style={styles.menuItem}
                        onPress={() => void handleDelete(post)}
                      >
                        <Text style={styles.deleteText}>
                          {confirmDeleteId === post.id
                            ? "Confirmar exclusão? Toque de novo"
                            : "🗑️ Excluir publicação"}
                        </Text>
                      </TouchableOpacity>
                      {confirmDeleteId === post.id && (
                        <Text style={styles.muted}>Excluir apaga a publicação para todo mundo e não tem volta.</Text>
                      )}
                    </>
                  )}
                </View>
              )}
              {openCommentsId === post.id && (
                <View style={styles.commentsBox}>
                  {commentsLoadingId === post.id ? (
                    <View style={styles.centerBox}>
                      <ActivityIndicator color="#34D399" />
                      <Text style={styles.muted}>Carregando comentários…</Text>
                    </View>
                  ) : (commentsByPost[post.id] ?? []).length === 0 ? (
                    <Text style={styles.muted}>Nenhum comentário ainda. Incentive! 👏</Text>
                  ) : (
                    (commentsByPost[post.id] ?? []).map((comment) => (
                      <View key={comment.id} style={styles.commentRow}>
                        <View style={styles.commentTexts}>
                          <Text style={styles.commentAuthor}>
                            {safeDisplayName(comment.displayName, comment.uid)}
                            {comment.uid === uid ? " (Você)" : ""}{" "}
                            <Text style={styles.postDate}>• {relativeDay(comment.createdAt)}</Text>
                          </Text>
                          <Text style={styles.commentText}>{comment.texto}</Text>
                          {confirmDeleteCommentId === comment.id && (
                            <Text style={styles.muted}>Excluir apaga o comentário para todo mundo.</Text>
                          )}
                        </View>
                        {(comment.uid === uid || master) && (
                          <TouchableOpacity
                            style={styles.textBtn}
                            onPress={() => void handleDeleteComment(post, comment)}
                          >
                            <Text style={styles.deleteText}>
                              {confirmDeleteCommentId === comment.id ? "Confirmar?" : "Excluir"}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    ))
                  )}
                  <View style={styles.commentComposer}>
                    <TextInput
                      style={styles.commentInput}
                      placeholder="Escreva um comentário..."
                      placeholderTextColor="#94A3B8"
                      value={commentDrafts[post.id] ?? ""}
                      onChangeText={(text) =>
                        setCommentDrafts((prev) => ({ ...prev, [post.id]: text }))
                      }
                      maxLength={300}
                      multiline
                    />
                    <TouchableOpacity
                      style={[
                        styles.commentBtn,
                        (!commentDrafts[post.id]?.trim() || commentBusy) && styles.disabled,
                      ]}
                      disabled={!commentDrafts[post.id]?.trim() || commentBusy}
                      onPress={() => void handleComment(post)}
                    >
                      <Text style={styles.publishText}>{commentBusy ? "Enviando…" : "Comentar"}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  composer: { backgroundColor: "rgba(6,40,28,0.72)", borderColor: "rgba(52,211,153,0.5)", borderWidth: 2, borderRadius: 20, padding: 14, gap: 10 },
  input: { minHeight: 58, backgroundColor: "rgba(15,23,42,0.85)", borderColor: "rgba(52,211,153,0.4)", borderWidth: 2, borderRadius: 14, color: "#FFFFFF", fontSize: 17, lineHeight: 22, padding: 14, textAlignVertical: "top" },
  inputOpen: { minHeight: 116 },
  previewWrap: { gap: 8 },
  preview: { width: "100%", height: 220, borderRadius: 14 },
  removePhotoBtn: { minHeight: 56, justifyContent: "center", alignSelf: "flex-start" },
  removePhotoText: { color: "#FCA5A5", fontSize: 16, fontWeight: "900" },
  composerRow: { flexDirection: "row", gap: 10 },
  photoBtn: { width: 76, minHeight: 76, justifyContent: "center", alignItems: "center", backgroundColor: "rgba(15,23,42,0.85)", borderColor: "rgba(52,211,153,0.55)", borderWidth: 2, borderRadius: 18 },
  photoBtnText: { fontSize: 30 },
  publishBtn: { flex: 1, minHeight: 76, justifyContent: "center", alignItems: "center", backgroundColor: "#059669", borderRadius: 18, paddingHorizontal: 16 },
  publishText: { color: "#FFFFFF", fontSize: 21, fontWeight: "900", textAlign: "center" },
  disabled: { opacity: 0.55 },
  notice: { color: "#6EE7B7", fontSize: 16, fontWeight: "800" },
  error: { color: "#FCA5A5", fontSize: 16, fontWeight: "800", lineHeight: 21 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  sectionTitle: { color: "#A7F3D0", fontSize: 19, fontWeight: "900" },
  refreshBtn: { minHeight: 56, justifyContent: "center", paddingHorizontal: 10 },
  link: { color: "#34D399", fontSize: 16, fontWeight: "900" },
  centerBox: { alignItems: "center", gap: 8, paddingVertical: 18 },
  muted: { color: "#CBD5E1", fontSize: 15, lineHeight: 20 },
  postCard: { backgroundColor: "rgba(15,23,42,0.78)", borderColor: "rgba(52,211,153,0.35)", borderWidth: 2, borderRadius: 20, padding: 14, gap: 12 },
  authorRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 56, height: 56, borderRadius: 28 },
  avatarFallback: { backgroundColor: "#065F46", alignItems: "center", justifyContent: "center" },
  avatarLetter: { color: "#ECFDF5", fontWeight: "900", fontSize: 22 },
  authorInfo: { flex: 1, minWidth: 0, gap: 1 },
  authorName: { color: "#FFFFFF", fontSize: 18, fontWeight: "900" },
  postDate: { color: "#94A3B8", fontSize: 14 },
  menuBtn: { width: 60, minHeight: 60, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: "rgba(255,255,255,0.08)" },
  menuBtnText: { color: "#E2E8F0", fontSize: 20, fontWeight: "900" },
  postText: { color: "#F1F5F9", fontSize: 18, lineHeight: 25 },
  postPhoto: { width: "100%", height: 300, borderRadius: 16 },
  postActions: { flexDirection: "row", gap: 10 },
  actionBtn: { flex: 1, minHeight: 60, justifyContent: "center", alignItems: "center", borderColor: "rgba(52,211,153,0.45)", borderWidth: 2, borderRadius: 999, paddingHorizontal: 12 },
  likeBtnActive: { backgroundColor: "rgba(190,24,93,0.28)", borderColor: "rgba(244,114,182,0.65)" },
  actionText: { color: "#E2E8F0", fontSize: 18, fontWeight: "900" },
  likeTextActive: { color: "#FBCFE8" },
  menuBox: { gap: 6, borderTopWidth: 1, borderTopColor: "rgba(52,211,153,0.25)", paddingTop: 8 },
  menuItem: { minHeight: 60, justifyContent: "center", paddingHorizontal: 10, borderRadius: 14, backgroundColor: "rgba(127,29,29,0.25)" },
  deleteText: { color: "#FCA5A5", fontSize: 17, fontWeight: "900" },
  reportedText: { color: "#6EE7B7", fontSize: 16, fontWeight: "800", paddingVertical: 8 },
  emptyBox: { backgroundColor: "rgba(15,23,42,0.78)", borderColor: "rgba(52,211,153,0.35)", borderWidth: 2, borderRadius: 20, padding: 16, gap: 12 },
  emptyTitle: { color: "#FFFFFF", fontSize: 20, fontWeight: "900" },
  commentsBox: { gap: 10, borderTopWidth: 1, borderTopColor: "rgba(52,211,153,0.25)", paddingTop: 12 },
  commentRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  commentTexts: { flex: 1, minWidth: 0, gap: 2 },
  commentAuthor: { color: "#A7F3D0", fontSize: 15, fontWeight: "900" },
  commentText: { color: "#F1F5F9", fontSize: 16, lineHeight: 22 },
  textBtn: { minHeight: 56, justifyContent: "center", paddingHorizontal: 8 },
  commentComposer: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "stretch" },
  commentInput: { flexGrow: 1, flexBasis: 180, minHeight: 60, backgroundColor: "rgba(15,23,42,0.85)", borderColor: "rgba(52,211,153,0.4)", borderWidth: 2, borderRadius: 14, color: "#FFFFFF", fontSize: 16, paddingHorizontal: 14, paddingVertical: 12 },
  commentBtn: { minHeight: 60, justifyContent: "center", alignItems: "center", backgroundColor: "#059669", borderRadius: 14, paddingHorizontal: 18 },
});
