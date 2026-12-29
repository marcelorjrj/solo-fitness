import React from "react";
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

/** Contato do responsável pelo app (master), para privacidade e exclusão de conta. */
export const MASTER_CONTACT_EMAIL = "marcelonogueirabarros@gmail.com";

const SECTIONS: { title: string; body: string }[] = [
  {
    title: "O que o Solo Fitness guarda",
    body:
      "Para o jogo funcionar, guardamos: seu e-mail e nome de exibição (login), seu progresso " +
      "(nível, XP, moedas, itens, missões, ofensiva e corridas), sua guilda e amigos, e as " +
      "publicações e mensagens que você mesmo enviar no app. Seu e-mail não aparece para " +
      "outros caçadores — só o master (responsável pelo app) vê, para identificar contas. " +
      "Não vendemos seus dados e não " +
      "usamos seus dados para propaganda de terceiros.",
  },
  {
    title: "Localização: só cidade e estado",
    body:
      "Se você autorizar, usamos sua localização uma vez para descobrir sua cidade e estado " +
      "(ex.: \"RJ - Teresópolis\") e te colocar no ranking da sua região. Não guardamos seu " +
      "endereço, não acompanhamos você em tempo real e a região não é escolhida manualmente " +
      "para o ranking ficar justo. Sem autorização, o app continua funcionando.",
  },
  {
    title: "Fotos que você envia",
    body:
      "Foto de perfil, foto da guilda, fotos do feed e foto do treino são comprimidas " +
      "no seu aparelho e guardadas como texto (base64) no banco de dados do app (Firestore, " +
      "do Google Firebase). Foto de perfil, guilda e feed são visíveis para outros caçadores. " +
      "Envie só fotos que você pode mostrar.",
  },
  {
    title: "Documento de professor e academia (CREF/CNPJ)",
    body:
      "Quem quer ser professor verificado envia CREF, estado e foto da carteira; quem quer " +
      "academia verificada envia CNPJ e foto. Esses documentos são privados: só o master " +
      "(responsável pelo app) vê, apenas para aprovar ou recusar a verificação. Eles não " +
      "aparecem no seu perfil público nem para outros usuários.",
  },
  {
    title: "Premium e teste grátis",
    body:
      "O plano grátis tem missões, corrida, guilda e ranking. O Premium (R$ 9,90/mês ou " +
      "R$ 79,90/ano) libera Treino Livre, poção semanal de XP, troca de missão grátis e " +
      "cosméticos exclusivos. O teste grátis de 7 dias pode ser usado uma única vez por conta " +
      "e não pede cartão. Enquanto a assinatura automática não abre, a ativação é feita pelo master.",
  },
  {
    title: "Regras do jogo (termos de uso)",
    body:
      "Registre seus treinos na sua conta; contas podem ser suspensas em caso de abuso. " +
      "Professores e academias só prescrevem treino depois " +
      "de verificados. Respeite os outros caçadores no feed, nas mensagens e nos duelos; " +
      "pedidos de ajuda podem ser enviados com mensagem e foto para o master avaliar.",
  },
  {
    title: "Saúde",
    body:
      "O Solo Fitness é um jogo para incentivar atividade física. Ele não substitui orientação " +
      "médica nem de um profissional de educação física. Respeite seus limites, pare se sentir " +
      "dor e procure um profissional de saúde antes de começar ou intensificar treinos.",
  },
  {
    title: "Excluir sua conta e seus dados",
    body:
      `Você pode pedir a exclusão da sua conta e dos seus dados a qualquer momento pelo e-mail ` +
      `${MASTER_CONTACT_EMAIL}, usando o mesmo e-mail da conta. Apagamos seu login, progresso, ` +
      "perfil público, fotos e documentos enviados. Publicações já compartilhadas fora do app " +
      "(ex.: imagem enviada a um amigo) não estão sob nosso controle.",
  },
  {
    title: "Contato",
    body:
      `Dúvidas sobre privacidade, seus dados ou estes termos: fale com o master pelo e-mail ` +
      `${MASTER_CONTACT_EMAIL}.`,
  },
];

/**
 * Política de privacidade + termos em português claro, acessível da tela
 * de login e do rodapé do Início. Texto simples para quem tem pouca
 * prática com celular: o que guarda, o que é privado e como excluir.
 */
export function PrivacyModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>🔒 Privacidade e termos</Text>
          <Text style={styles.intro}>
            Resumo claro de como o Solo Fitness trata seus dados e das regras do jogo.
          </Text>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            {SECTIONS.map((section) => (
              <View key={section.title} style={styles.section}>
                <Text style={styles.sectionTitle}>{section.title}</Text>
                <Text style={styles.sectionBody}>{section.body}</Text>
              </View>
            ))}
          </ScrollView>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Fechar privacidade e termos"
          >
            <Text style={styles.closeBtnText}>Entendi, fechar</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(2,6,16,0.82)",
    justifyContent: "center",
    padding: 16,
  },
  sheet: {
    backgroundColor: "#0A1930",
    borderColor: "rgba(56,189,248,0.55)",
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    gap: 10,
    maxHeight: "92%",
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
  },
  title: { color: "#FFFFFF", fontSize: 20, fontWeight: "900" },
  intro: { color: "#BAE6FD", fontSize: 14, lineHeight: 19 },
  scroll: { flexShrink: 1 },
  scrollContent: { gap: 14, paddingBottom: 4 },
  section: { gap: 4 },
  sectionTitle: { color: "#67E8F9", fontSize: 15, fontWeight: "900" },
  sectionBody: { color: "#E2E8F0", fontSize: 14, lineHeight: 20 },
  closeBtn: {
    backgroundColor: "#0284C7",
    borderRadius: 12,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  closeBtnText: { color: "#FFFFFF", fontSize: 16, fontWeight: "900" },
});
