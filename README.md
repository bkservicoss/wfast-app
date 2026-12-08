<p align="center"><img src="https://bkservicoss.com.br/assets/logo_bk_completo.png" alt="BK Serviços &amp; Sistemas" width="300"></p>

<p align="center"><strong>wFAST: bot de respostas automatizadas e rápidas para o WhatsApp.</strong><br>
API oficial do WhatsApp (Cloud API da Meta) · Supabase Edge Functions (Deno/TypeScript) · Área da Equipe da BK</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-primeira%20vers%C3%A3o-E47800" alt="status">
  <img src="https://img.shields.io/badge/WhatsApp-Cloud%20API-1A1A1A" alt="WhatsApp Cloud API">
  <img src="https://img.shields.io/badge/Supabase-Edge%20Functions-A85400" alt="Supabase Edge Functions">
  <img src="https://img.shields.io/badge/uso-privado-5E5850" alt="uso privado">
</p>

---

## Sumário

1. [Visão geral](#1-visão-geral)
2. [Estado do projeto](#2-estado-do-projeto)
3. [Como o bot responde](#3-como-o-bot-responde)
4. [Configuração](#4-configuração)
5. [Banco de dados](#5-banco-de-dados)
6. [Área da Equipe](#6-área-da-equipe)
7. [Custos da Meta](#7-custos-da-meta)
8. [Estrutura do repositório](#8-estrutura-do-repositório)
9. [Segurança](#9-segurança)
10. [Pendências](#10-pendências)

---

## 1. Visão geral

| Item | Detalhe |
|---|---|
| Produto | wFAST, mantido pela BK Serviços &amp; Sistemas |
| O que faz | Responde clientes no WhatsApp na hora: menu numerado, palavras-chave, horário de atendimento, respostas com IA e passagem para uma pessoa da equipe |
| Para quem | Primeiro o WhatsApp da própria BK, depois os clientes (cada comércio com o seu número, montado e mantido pela BK) |
| Conexão | API oficial do WhatsApp (Cloud API da Meta). Sem QR Code e sem risco de banimento por uso não oficial |
| Onde roda | Edge Functions `wfast-webhook` e `wfast-painel` no banco integrado da BK (Supabase `nmrxdymgxqlgrgeizgso`, São Paulo). Nada fica ligado num servidor: a função acorda a cada mensagem |
| Gestão | Área da Equipe da BK, item **wFAST** (repositório `bkservicoss.github.io`, tela `equipe/telas/wfast.js`) |
| Site | Repositório público `bkservicoss/wfast` (GitHub Pages) |
| IA | Provedor, modelo e chave da BK (Área da Equipe → Administrativo → IA, módulo BK): Gemini ou Anthropic |

## 2. Estado do projeto

| Parte | Estado |
|---|---|
| Motor de respostas (`motor.ts`) | Pronto, com 14 testes |
| Webhook da Meta (`wfast-webhook`) | Pronto: confere a assinatura, grava conversas e mensagens, responde e marca como lida |
| Respostas com IA | Prontas; usam a configuração de IA da BK |
| Ações da equipe (`wfast-painel`) | Prontas: salvar token, testar conexão, responder conversa |
| Área `wfast` no banco (migração `001_wfast.sql`) | Escrita; aplicar no banco integrado |
| Tela na Área da Equipe | Pronta no `bkservicoss.github.io` (precisa da migração `011_wfast.sql` de lá) |
| Conta e número na Meta | A fazer (seção 4) |
| Site de apresentação | A fazer, no repositório `wfast` |

## 3. Como o bot responde

A cada mensagem, o motor segue esta ordem e para na primeira que servir:

| Ordem | Situação | O que acontece |
|---|---|---|
| 1 | Conversa com atendente | O bot fica quieto e a mensagem aparece para a equipe. Se a conversa parou há mais horas que o prazo do bot (padrão 12 h), ela volta para o bot |
| 2 | Pedido de atendente | Palavras como *atendente*, *humano*, *falar com alguém* passam a conversa para a equipe; fora do horário, avisa também |
| 3 | Saudação ou conversa nova | Boas-vindas e menu numerado (*oi*, *bom dia*, *menu*, *0*...). Fora do horário, o aviso vem antes |
| 4 | Número do menu | Responde a opção, ou passa para a equipe se a opção tiver a ação "atendente" |
| 5 | Palavra-chave | Procura os gatilhos de todas as respostas ativas, na ordem cadastrada |
| 6 | IA ligada no bot | Responde com as informações do negócio e as respostas prontas. Se não souber, passa para a equipe |
| 7 | Nada serviu | Mensagem de "não entendi" com o menu |

Áudio, foto e figurinha são guardados como `[audio]`, `[image]`... e o bot explica que entende só texto.

## 4. Configuração

Tudo pelo navegador, sem instalar nada.

**4.1 Banco.** Aplicar `supabase/migrations/001_wfast.sql` e, depois, `supabase/migrations/011_wfast.sql` do `bkservicoss.github.io` (Supabase → SQL Editor, ou pelo Claude).

**4.2 Publicar as funções.** Em **wfast-app → Settings → Secrets and variables → Actions → New repository secret**, crie `SUPABASE_ACCESS_TOKEN` (Supabase → Account → Access Tokens). A cada mudança em `supabase/functions/` a rotina **Publicar Edge Functions** testa e publica. Para publicar na mão: **Actions → Publicar Edge Functions → Run workflow**.

**4.3 Segredos das funções.** Em **Supabase → Edge Functions → Secrets**:

| Secret | O que é |
|---|---|
| `WFAST_VERIFY_TOKEN` | Uma senha inventada por você (letras e números). A mesma vai no campo "Verificar token" da Meta |
| `META_APP_SECRET` | Meta for Developers → seu app → **Configurações do app → Básico → Chave secreta do app** |

**4.4 App na Meta.**
1. Em [developers.facebook.com](https://developers.facebook.com), **Meus apps → Criar app → Outro → Empresa** e adicione o produto **WhatsApp**.
2. Em **WhatsApp → Configuração da API**, copie a **Identificação do número de telefone** e a **Identificação da conta do WhatsApp Business**. A Meta dá um número de teste grátis para começar.
3. Em **WhatsApp → Configuração → Webhook**, cole o endereço que a Área da Equipe mostra (`https://nmrxdymgxqlgrgeizgso.supabase.co/functions/v1/wfast-webhook`) e o `WFAST_VERIFY_TOKEN`. Clique em **Verificar e salvar** e assine o campo **messages**.
4. Token permanente: **Configurações do negócio → Usuários → Usuários do sistema → Adicionar** (Administrador), **Gerar token** com as permissões `whatsapp_business_messaging` e `whatsapp_business_management`. Cole o token **só** na Área da Equipe (wFAST → bot → Conexão).

**4.5 Cadastrar o bot.** Na Área da Equipe, **wFAST → + Novo bot**: cliente, número, identificações da Meta, textos, horário, respostas e IA. Salve o token, clique em **Testar conexão** e ligue o bot.

## 5. Banco de dados

Área (schema) `wfast` no banco integrado. A Área da Equipe enxerga as tabelas pelas visões `equipe.wfast_*`, com as regras de acesso das tabelas valendo para quem consulta.

| Tabela | Conteúdo |
|---|---|
| `wfast.bots` | Um por número: cliente (`equipe.clientes`), identificações da Meta, textos, horário (`{"seg":["08:00","18:00"]}`), fuso, palavras de atendente, prazo para devolver ao bot e IA |
| `wfast.respostas` | Opções do menu (número) e respostas por palavra-chave, com ação "responder" ou "atendente" |
| `wfast.conversas` | Uma por contato e bot: estado (`bot`, `atendente`, `encerrada`), responsável, não lidas, última entrada (janela de 24 h) |
| `wfast.mensagens` | Entradas e saídas, autor (`cliente`, `bot`, `ia`, `equipe`), id da Meta e status de entrega |
| `wfast.segredos_bot` | Token da Meta de cada bot. Sem nenhuma regra de acesso: só as funções leem |

Acesso: quem tem a área **wfast** no módulo BK (Administrador, Vendedor e Desenvolvedor, ajustável em Administrativo → Permissões).

## 6. Área da Equipe

| Aba | O que faz |
|---|---|
| Conversas | Lista por bot, com as que esperam atendente no topo. Abre o histórico, responde pelo número do bot, devolve ao bot ou encerra |
| Bots | Cadastro e textos de cada bot, horário, IA, conexão com a Meta (token, teste) e liga/desliga |
| Respostas | Menu numerado e palavras-chave de cada bot, com prévia do menu |

A equipe só consegue responder enquanto a janela de 24 horas da Meta está aberta (a partir da última mensagem do cliente).

## 7. Custos da Meta

Sem mensalidade da Meta. Desde 1º/10/2026 a Meta cobra cada resposta entregue (mensagens de serviço), com valor igual ao de utilidade no Brasil (cerca de R$ 0,035 por mensagem, com faixa gratuita mensal). Conferir a tabela atual em **WhatsApp Manager → Visão geral → Preços** antes de orçar para um cliente.

## 8. Estrutura do repositório

```
wfast-app/
├── .github/workflows/
│   ├── funcoes.yml          # testa e publica wfast-webhook e wfast-painel
│   └── testes.yml           # testes do motor, cópias e tipos
├── supabase/
│   ├── migrations/001_wfast.sql
│   └── functions/
│       ├── _compartilhado/  # fonte de comum.ts e motor.ts
│       ├── webhook/         # index.ts, ia.ts + cópias de comum.ts e motor.ts
│       └── painel/          # index.ts + cópia de comum.ts
├── testes/
│   ├── motor.test.mjs
│   └── copias.test.mjs
├── CLAUDE.md
└── README.md
```

## 9. Segurança

- Nenhum token, senha ou chave neste repositório. Token da Meta em `wfast.segredos_bot` (só as funções leem), segredos do webhook nas Secrets do Supabase, token de publicação nas Secrets do GitHub.
- O webhook só aceita eventos com a assinatura `X-Hub-Signature-256` válida do app da Meta.
- O `wfast-painel` confere o login e a permissão da área **wfast** antes de qualquer ação.
- A IA tem ordem de nunca pedir senha, cartão ou documento, e de não inventar preços.

## 10. Pendências

- [ ] Aplicar as migrações `001_wfast.sql` (aqui) e `011_wfast.sql` (`bkservicoss.github.io`)
- [ ] Criar o Secret `SUPABASE_ACCESS_TOKEN` neste repositório e publicar as funções
- [ ] Criar o app na Meta, os secrets `WFAST_VERIFY_TOKEN` e `META_APP_SECRET` e ligar o webhook
- [ ] Salvar a chave de IA da BK (Administrativo → IA), para as respostas com IA funcionarem
- [ ] Primeiro bot: WhatsApp da BK
- [ ] Logo e cores do wFAST
- [ ] Site de apresentação no repositório `wfast`

<p align="center"><sub>Projeto privado · BK Serviços &amp; Sistemas</sub></p>
