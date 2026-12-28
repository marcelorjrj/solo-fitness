# ⚔️ Solo Fitness

[![Build web](https://github.com/marcelorjrj/solo-fitness/actions/workflows/build-web.yml/badge.svg)](https://github.com/marcelorjrj/solo-fitness/actions/workflows/build-web.yml)
[![CI](https://github.com/marcelorjrj/solo-fitness/actions/workflows/ci.yml/badge.svg)](https://github.com/marcelorjrj/solo-fitness/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Firestore-FFCA28?logo=firebase&logoColor=black)
[![Licença MIT](https://img.shields.io/badge/licença-MIT-green.svg)](LICENSE)

**Solo Fitness** é um aplicativo de treino gamificado em estilo RPG: você vira um
caçador, cumpre missões diárias, ganha XP, sobe de nível e de rank, equipa itens,
disputa o ranking da sua cidade e treina com a orientação de professores e
academias verificados.

🌐 **App no ar:** https://marcelorjrj.github.io/solo-fitness/

## Funcionalidades

- 🎯 **Missões diárias e Missão Extra** com XP, moedas, ofensiva (streak) e lembretes
- 🏃 **Corrida** com distância, ritmo e histórico, no estilo de apps de corrida
- 🏋️ **Treino Livre** (Premium) com catálogo de exercícios
- 🏰 **Guildas e academias verificadas** — academia com CNPJ validado pelo master;
  grupos da comunidade sem CNPJ participam do social e dos desafios, sem prescrever treino
- 👨‍🏫 **Professores verificados por CREF** que prescrevem séries para um caçador
  específico e avaliam o treino executado
- 📍 **Ranking por geolocalização** — o ranking é o da cidade onde você está,
  sem seletor manual de região
- 👥 **Social**: amigos, mensagens, feed de texto e foto, últimas atividades no perfil
- ⚔️ **Duelos entre caçadores**, inclusive valendo moedas
- 🛒 **Loja** de cosméticos, títulos e consumíveis, com tesouro da guilda
- 🧑‍🎨 **Avatar vestível** (masculino/feminino) que respira e veste os itens
  equipados, com cor e brilho por raridade
- 📣 **Compartilhamento** de treino, corrida e conquistas em cartão de celebração
- ⭐ **Premium**: Treino Livre, poção semanal de XP, troca de missão grátis e
  cosméticos exclusivos. Por enquanto a ativação é feita pelo master — o gateway
  de pagamento ainda não está ligado.

## Stack

- **Expo SDK 58 + React Native + TypeScript** (web, Android e iOS a partir do mesmo código)
- **Firebase** — Authentication (e-mail/senha e Google) e Cloud Firestore
- **GitHub Actions + GitHub Pages** para a versão web

## Como rodar localmente

Pré-requisitos: Node.js 20+ e npm.

```bash
git clone https://github.com/marcelorjrj/solo-fitness.git
cd solo-fitness
npm install
npm run web     # versão web no navegador
# ou
npm start       # servidor de desenvolvimento do Expo (celular/emulador)
```

## Scripts

| Script | O que faz |
| --- | --- |
| `npm start` | Servidor de desenvolvimento do Expo |
| `npm run web` | Abre a versão web |
| `npm run android` / `npm run ios` | Abre no emulador/dispositivo |
| `npm run typecheck` | Verificação de tipos (`tsc --noEmit`) |
| `npm run build:web` | Exporta a versão web para `docs/` |

## Estrutura do projeto

```
App.tsx               # entrada: login e tela principal
src/
  screens/            # telas (SoloRpgScreen)
  components/         # painéis e componentes de UI
  services/           # regras de negócio e acesso ao Firebase
  assets/             # arte do avatar e dos itens (base64)
firestore.rules       # regras de segurança do Cloud Firestore
public/               # manifest e service worker (PWA)
docs/                 # exportação web publicada (gerada pelo CI)
```

## Deploy

A cada push na branch `main`, o workflow
[build-web](.github/workflows/build-web.yml) instala as dependências com
`npm ci`, roda o typecheck, exporta a versão web para `docs/` e publica via
GitHub Pages. O workflow [CI](.github/workflows/ci.yml) valida typecheck e
exportação em pushes e pull requests.

## Firebase

As regras de segurança ficam em [`firestore.rules`](firestore.rules). Ao
alterá-las, publique o arquivo inteiro no console do Firebase
(Firestore → Regras → colar substituindo tudo → Publicar). Fotos são
comprimidas e guardadas no próprio Firestore, sem custo de Storage.

## Contribuição

Veja [CONTRIBUTING.md](CONTRIBUTING.md). Para reportar problemas de segurança,
veja [SECURITY.md](SECURITY.md).

## Licença

[MIT](LICENSE) © Marcelo Nogueira Barros
