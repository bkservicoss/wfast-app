# wFAST (bot) — instruções para o Claude

Bot de respostas automatizadas e rápidas para o WhatsApp, pela **API oficial da Meta (Cloud API)**. Repositório privado da **BK Serviços & Sistemas**. Site público no repositório `bkservicoss/wfast`; gestão na Área da Equipe (`bkservicoss/bkservicoss.github.io`, tela `equipe/telas/wfast.js`).

## Como o dono trabalha
- **Não instala nada no computador.** Tudo na nuvem: GitHub (navegador), Actions e Supabase. Passo a passo curto, com o caminho exato dos menus.
- Fala português do Brasil. Código voltado ao usuário, README, commits e textos do bot em português.
- Decisões a ajustar: perguntar em checklist com opções clicáveis.

## Mapa
- `supabase/functions/_compartilhado/`: **fonte** de `comum.ts` (cliente do banco, envio pela Graph API, versão `GRAPH`) e `motor.ts` (decide a resposta; sem banco e sem rede). Cópias idênticas em `webhook/` e `painel/`, porque cada função sobe sozinha. Mudou a fonte, copie e rode os testes.
- `webhook/` → função **`wfast-webhook`**: GET verifica o webhook (`WFAST_VERIFY_TOKEN`); POST confere `X-Hub-Signature-256` com `META_APP_SECRET`, responde 200 e processa em segundo plano (`EdgeRuntime.waitUntil`). `ia.ts` lê a IA da BK em `equipe.segredos` (`ia_provedor`, `ia_chave_*`, `ia_modelo_*`).
- `painel/` → função **`wfast-painel`**: ações da Área da Equipe (`info`, `salvar_token`, `testar`, `enviar`), só para quem passa em `equipe.pode('wfast', 'bk')`.
- Banco: o wFAST é uma **subárea da BK**. As tabelas ficam na área (schema) `equipe`, com o prefixo `wfast_` (`wfast_bots`, `wfast_respostas`, `wfast_conversas`, `wfast_mensagens`, `wfast_segredos_bot`), criadas pela migração `supabase/migrations/011_wfast.sql` do `bkservicoss.github.io` (fonte única do SQL). Ela também põe a área `wfast` no `meu_acesso`, em Permissões e no Início.
- `testes/`: `node --test testes/*.test.mjs` (Node 22 lê o TypeScript do motor direto). `deno check` nas funções roda no Actions.
- `.github/workflows/funcoes.yml` publica as funções com o prefixo `wfast-` (Secret `SUPABASE_ACCESS_TOKEN`); `testes.yml` roda antes.

## Banco integrado
- Projeto Supabase `nmrxdymgxqlgrgeizgso` (São Paulo). O wFAST vive dentro da área da BK (`equipe`), lê `equipe.clientes` (cliente do bot) e `equipe.segredos` (IA). Acesso: `equipe.pode('wfast', 'bk')`.
- Token da Meta de cada bot em `equipe.wfast_segredos_bot`: RLS ligado e **nenhuma** política. Nunca expor por visão, função pública ou resposta ao site.
- Ordem do motor: atendente em andamento → pedido de atendente → saudação/menu → número → palavra-chave → IA → "não entendi". Mudou a ordem, atualize os testes e a seção 3 do README.

## Regras
- **Só API oficial da Meta.** Nada de Baileys, Evolution por QR Code ou outras bibliotecas não oficiais: o bot atende números de clientes e um banimento seria grave.
- Respeitar a janela de 24 horas: fora dela, só modelos (templates) aprovados, que ainda não existem no wFAST.
- Segredos só em Secrets do Supabase, Secrets do GitHub ou `equipe.wfast_segredos_bot`. Nunca no código, no README, no CLAUDE.md nem na memória. Se o dono colar um token no chat, orientar a gerar outro e salvar direto no lugar certo.
- Nos textos públicos e do bot, a BK fala como equipe ("a gente", "nossa equipe"). Nunca dizer que a BK é MEI. Preços dos serviços da BK nunca aparecem (sob orçamento).
- Site do wFAST (repositório `wfast`): link **"BK Serviços ↗"** para `https://bkservicoss.com.br/` na barra superior (nova aba, também no menu do celular) e prévia do link para o WhatsApp editável na Área da Equipe (*Comunicação → Link de divulgação*), com a rotina *Prévia do WhatsApp*.
- Identidade visual: construção do logo do dFAST nas cores do WhatsApp (`#25D366`, `#128C7E`, `#075E54`, `#DCF8C6`, `#0B141A`). Arte em `assets/`, gerada por `ferramentas/arte.py`; o site `wfast` tem cópia de `assets/`.
- Imagens e diagramas só quando o dono pedir.
- Toda mudança neste repositório entra no README no mesmo trabalho.
