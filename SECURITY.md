# Política de segurança

## Reportando uma vulnerabilidade

Se você encontrar uma falha de segurança no Solo Fitness, **não abra uma issue
pública com detalhes exploráveis nem exponha dados de usuários**.

Descreva o problema de forma resumida (onde acontece e o impacto) em contato
privado com o mantenedor pelo GitHub ([@marcelorjrj](https://github.com/marcelorjrj)),
sem incluir senhas, tokens ou dados pessoais de terceiros. A correção será
avaliada e aplicada com prioridade.

## Boas práticas do projeto

- Nenhum segredo (chaves privadas, senhas, tokens) é versionado neste repositório.
- O acesso aos dados é controlado pelas regras do Cloud Firestore
  (`firestore.rules`): cada usuário só escreve nos próprios dados, e ações
  administrativas são restritas ao master.
- Documentos de verificação profissional (CREF/CNPJ) são privados e visíveis
  apenas para o dono e para o master.
