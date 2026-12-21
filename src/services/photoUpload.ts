import * as ImagePicker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";

export type PhotoFolder = "profilePhotos" | "reportPhotos" | "guildPhotos";

/**
 * Abre a galeria, comprime a foto e devolve como data URI (base64),
 * para guardar direto no Firestore — sem Firebase Storage/cartão.
 * Retorna null se a pessoa cancelar.
 */
export async function pickAndUploadPhoto(_uid: string, folder: PhotoFolder): Promise<string | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error("Permissão de fotos negada. Libere o acesso às fotos para continuar.");
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: folder !== "reportPhotos",
    aspect: [1, 1],
    quality: 0.8,
  });
  if (result.canceled || !result.assets?.length) return null;

  const maxWidth = folder === "reportPhotos" ? 720 : 384;
  const asset = result.assets[0];
  const actions = asset.width > maxWidth ? [{ resize: { width: maxWidth } }] : [];
  const compressed = await manipulateAsync(asset.uri, actions, {
    compress: 0.55,
    format: SaveFormat.JPEG,
    base64: true,
  });
  if (!compressed.base64) throw new Error("Não consegui processar a foto. Tente outra imagem.");
  return `data:image/jpeg;base64,${compressed.base64}`;
}
