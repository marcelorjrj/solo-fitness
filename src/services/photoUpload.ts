import * as ImagePicker from "expo-image-picker";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { storage } from "../firebaseConfig";

export type PhotoFolder = "profilePhotos" | "reportPhotos" | "guildPhotos";

/**
 * Abre a galeria, envia a foto escolhida para o Firebase Storage
 * e devolve a URL pública. Retorna null se a pessoa cancelar.
 */
export async function pickAndUploadPhoto(uid: string, folder: PhotoFolder): Promise<string | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error("Permissão de fotos negada. Libere o acesso às fotos para continuar.");
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.7,
  });
  if (result.canceled || !result.assets?.length) return null;

  const asset = result.assets[0];
  const response = await fetch(asset.uri);
  const blob = await response.blob();
  const extension = (asset.mimeType?.split("/")[1] || "jpg").replace("jpeg", "jpg");
  const path = `${folder}/${uid}/${Date.now()}.${extension}`;
  const fileRef = ref(storage, path);
  await uploadBytes(fileRef, blob, { contentType: asset.mimeType || "image/jpeg" });
  return getDownloadURL(fileRef);
}
