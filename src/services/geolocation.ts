import * as Location from "expo-location";
import { Platform } from "react-native";

export interface DetectedRegion {
  /** Formato usado no ranking: "UF - Cidade" (ex.: "RJ - Teresópolis"). */
  regiao: string;
  cidade: string;
  uf: string;
}

const UF_POR_ESTADO: Record<string, string> = {
  acre: "AC", alagoas: "AL", amapa: "AP", amazonas: "AM", bahia: "BA",
  ceara: "CE", "distrito federal": "DF", "espirito santo": "ES", goias: "GO",
  maranhao: "MA", "mato grosso": "MT", "mato grosso do sul": "MS",
  "minas gerais": "MG", para: "PA", paraiba: "PB", parana: "PR",
  pernambuco: "PE", piaui: "PI", "rio de janeiro": "RJ",
  "rio grande do norte": "RN", "rio grande do sul": "RS", rondonia: "RO",
  roraima: "RR", "santa catarina": "SC", "sao paulo": "SP", sergipe: "SE",
  tocantins: "TO",
};

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
}

function toRegion(cidade: string | null | undefined, estado: string | null | undefined): DetectedRegion | null {
  const city = cidade?.trim();
  const state = estado?.trim();
  if (!city || !state) return null;
  const uf = state.length === 2 ? state.toUpperCase() : UF_POR_ESTADO[normalize(state)];
  if (!uf) return null;
  return { regiao: `${uf} - ${city}`, cidade: city, uf };
}

async function reverseGeocodeWeb(latitude: number, longitude: number): Promise<DetectedRegion | null> {
  // reverseGeocodeAsync do expo-location não roda na web; usa geocodificação
  // reversa gratuita, só cidade/estado são aproveitados (coordenadas não são salvas).
  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=pt`;
  const response = await fetch(url);
  if (!response.ok) return null;
  const data = (await response.json()) as {
    city?: string;
    locality?: string;
    principalSubdivision?: string;
    principalSubdivisionCode?: string;
    countryCode?: string;
  };
  if (data.countryCode && data.countryCode !== "BR") return null;
  const uf = data.principalSubdivisionCode?.split("-").pop();
  return toRegion(data.city || data.locality, uf || data.principalSubdivision);
}

/**
 * A permissão de localização já foi concedida? Consulta sem pedir nada
 * (não abre o popup do sistema). Use para só detectar direto quando a
 * pessoa já autorizou; senão, explique antes e peça pelo botão.
 */
export async function hasLocationPermission(): Promise<boolean> {
  try {
    const { status } = await Location.getForegroundPermissionsAsync();
    return status === "granted";
  } catch {
    return false;
  }
}

/**
 * Detecta a região atual ("UF - Cidade") por geolocalização.
 * Retorna null se a permissão for negada, estiver fora do Brasil ou falhar.
 * Nenhuma coordenada é persistida — só cidade/UF.
 * Com `requestPermission: false`, só detecta se já estiver autorizado.
 */
export async function detectCurrentRegion(
  options: { requestPermission?: boolean } = {}
): Promise<DetectedRegion | null> {
  try {
    const { status } =
      options.requestPermission === false
        ? await Location.getForegroundPermissionsAsync()
        : await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") return null;
    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const { latitude, longitude } = position.coords;
    if (Platform.OS === "web") return await reverseGeocodeWeb(latitude, longitude);
    const addresses = await Location.reverseGeocodeAsync({ latitude, longitude });
    const address = addresses[0];
    if (!address) return null;
    if (address.isoCountryCode && address.isoCountryCode !== "BR") return null;
    return toRegion(address.city || address.subregion, address.region);
  } catch (error) {
    console.warn("[geolocation] Não foi possível detectar a região:", error);
    return null;
  }
}
