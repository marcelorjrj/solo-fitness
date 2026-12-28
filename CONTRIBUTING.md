# Contribuindo com o Solo Fitness

Obrigado pelo interesse! Este é um projeto em evolução; contribuições são bem-vindas.

## Preparando o ambiente

```bash
git clone https://github.com/marcelorjrj/solo-fitness.git
cd solo-fitness
npm install
npm run web
```

Requer Node.js 20+. Para adicionar pacotes, use `npx expo install <pacote>`
(versões compatíveis com o SDK do Expo).

## Antes de abrir um pull request

1. Rode a verificação de tipos: `npm run typecheck`
2. Confira que a versão web exporta: `npx expo export --platform web --output-dir /tmp/solo-fitness-web`
3. Teste o fluxo alterado em tela estreita (celular), sem texto vazando.

## Padrões

- Commits curtos e descritivos, de preferência no formato
  `feat: ...`, `fix: ...`, `docs: ...`, `build: ...`.
- Interface simples, pensando em quem tem pouca prática no celular.
- Não mostre nomes internos de desenvolvimento na interface do app.
- Não inclua segredos, senhas ou dados pessoais no código ou nos commits.
- Mudanças nas regras do Firestore (`firestore.rules`) devem ser descritas no PR,
  pois precisam ser publicadas manualmente no console do Firebase.
