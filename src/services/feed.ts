import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { db } from "../firebaseConfig";
import { safeDisplayName } from "./activities";

export interface FeedPost {
  id: string;
  uid: string;
  displayName: string;
  authorPhotoURL: string | null;
  texto: string;
  fotoURL: string | null;
  createdAt: number;
}

export interface PostLike {
  postId: string;
  uid: string;
}

export async function createPost(input: {
  uid: string;
  displayName: string;
  authorPhotoURL?: string | null;
  texto: string;
  fotoURL?: string | null;
}): Promise<void> {
  const texto = input.texto.trim().slice(0, 500);
  const fotoURL = input.fotoURL || null;
  if (!texto && !fotoURL) throw new Error("Escreva algo ou escolha uma foto para publicar.");
  if (fotoURL && fotoURL.length > 700_000) {
    throw new Error("Essa foto ficou grande demais. Tente outra foto.");
  }
  await addDoc(collection(db, "posts"), {
    uid: input.uid,
    displayName: safeDisplayName(input.displayName, input.uid),
    authorPhotoURL: input.authorPhotoURL || "",
    texto,
    fotoURL: fotoURL || "",
    createdAt: Date.now(),
  });
}

/** Últimos posts, mais novos primeiro (orderBy de campo único, sem índice composto). */
export async function loadFeed(max = 30): Promise<FeedPost[]> {
  const snap = await getDocs(
    query(collection(db, "posts"), orderBy("createdAt", "desc"), limit(max))
  );
  return snap.docs.map((entry) => {
    const data = entry.data();
    return {
      id: entry.id,
      uid: typeof data.uid === "string" ? data.uid : "",
      displayName: safeDisplayName(typeof data.displayName === "string" ? data.displayName : null, typeof data.uid === "string" ? data.uid : ""),
      authorPhotoURL: typeof data.authorPhotoURL === "string" ? data.authorPhotoURL : null,
      texto: typeof data.texto === "string" ? data.texto : "",
      fotoURL: typeof data.fotoURL === "string" ? data.fotoURL : null,
      createdAt: typeof data.createdAt === "number" ? data.createdAt : 0,
    } satisfies FeedPost;
  });
}

export async function deletePost(postId: string): Promise<void> {
  await deleteDoc(doc(db, "posts", postId));
}

export function likeDocId(postId: string, uid: string): string {
  return `${postId}_${uid}`;
}

export async function toggleLike(postId: string, uid: string, liked: boolean): Promise<void> {
  const ref = doc(db, "postLikes", likeDocId(postId, uid));
  if (liked) {
    await deleteDoc(ref);
  } else {
    await setDoc(ref, { postId, uid, createdAt: Date.now() });
  }
}

/** Curtidas dos posts exibidos (consulta `in` em blocos, sem índice composto). */
export async function loadLikes(postIds: string[]): Promise<PostLike[]> {
  const likes: PostLike[] = [];
  for (let i = 0; i < postIds.length; i += 30) {
    const chunk = postIds.slice(i, i + 30);
    if (!chunk.length) continue;
    const snap = await getDocs(query(collection(db, "postLikes"), where("postId", "in", chunk)));
    snap.docs.forEach((entry) => {
      const data = entry.data();
      if (typeof data.postId === "string" && typeof data.uid === "string") {
        likes.push({ postId: data.postId, uid: data.uid });
      }
    });
  }
  return likes;
}

export interface PostComment {
  id: string;
  postId: string;
  uid: string;
  displayName: string;
  texto: string;
  createdAt: number;
}

export interface CreateCommentInput {
  postId: string;
  uid: string;
  displayName: string;
  texto: string;
}

/** Comenta num post do feed (texto de até 300 caracteres). */
export async function createComment(input: CreateCommentInput): Promise<PostComment>;
export async function createComment(
  postId: string,
  uid: string,
  displayName: string,
  texto: string
): Promise<PostComment>;
export async function createComment(
  inputOrPostId: CreateCommentInput | string,
  uidArg?: string,
  displayNameArg?: string,
  textoArg?: string
): Promise<PostComment> {
  const input: CreateCommentInput =
    typeof inputOrPostId === "string"
      ? { postId: inputOrPostId, uid: uidArg ?? "", displayName: displayNameArg ?? "", texto: textoArg ?? "" }
      : inputOrPostId;
  const texto = input.texto.trim().slice(0, 300);
  if (!input.postId) throw new Error("Post não encontrado.");
  if (!texto) throw new Error("Escreva um comentário antes de enviar.");
  const comment: Omit<PostComment, "id"> = {
    postId: input.postId,
    uid: input.uid,
    displayName: safeDisplayName(input.displayName, input.uid),
    texto,
    createdAt: Date.now(),
  };
  const ref = await addDoc(collection(db, "postComments"), comment);
  return { id: ref.id, ...comment };
}

/** Comentários de um post, do mais antigo ao mais novo. */
export async function loadComments(postId: string, max = 100): Promise<PostComment[]> {
  const snap = await getDocs(
    query(collection(db, "postComments"), where("postId", "==", postId), limit(max))
  );
  return snap.docs
    .map((entry) => {
      const data = entry.data();
      return {
        id: entry.id,
        postId: typeof data.postId === "string" ? data.postId : postId,
        uid: typeof data.uid === "string" ? data.uid : "",
        displayName: safeDisplayName(typeof data.displayName === "string" ? data.displayName : null, typeof data.uid === "string" ? data.uid : ""),
        texto: typeof data.texto === "string" ? data.texto : "",
        createdAt: typeof data.createdAt === "number" ? data.createdAt : 0,
      } satisfies PostComment;
    })
    .sort((a, b) => a.createdAt - b.createdAt);
}

/** Apaga um comentário (dono ou master, pelas regras). */
export async function deleteComment(commentId: string | PostComment): Promise<void> {
  const id = typeof commentId === "string" ? commentId : commentId.id;
  await deleteDoc(doc(db, "postComments", id));
}
