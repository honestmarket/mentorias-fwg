# Plataforma de Mentorias FWG · Framework da Gestão

Mentorados, agenda, plano de trabalho, Canvas FWG (com registros datados e PDF), financeiro do mentor e Portal do Mentorado.

- Produção: https://mentorias-fwg.netlify.app (a Netlify publica a pasta `site/` a cada alteração na branch `main`)
- Banco, login e arquivos: Supabase, projeto `mentorias-fwg` (ref `wdnmmvxjxoqlztcnxopy`)
- Versão de desenvolvimento: artefato "Plataforma de Mentorias FWG" no Claude

## Espelhamento
A plataforma é desenvolvida no Claude e espelhada aqui. A pasta `claude/` guarda os arquivos exatamente
como estão no artefato; `src/build.py` gera o site a partir deles, trocando apenas a camada de dados.

| Pasta | Conteúdo |
|---|---|
| `claude/` | `index.html`, `canvas.html` e `vendor/` da versão do Claude (não editar à mão aqui) |
| `src/` | `shim.js` (Supabase no lugar das capacidades do Claude: banco, login, arquivos, downloads), `auth.css` e `build.py` |
| `site/` | O que vai ao ar (gerado) + `config.js` (URL e chave pública do Supabase) |
| `supabase/migrations/` | Alterações do banco, numeradas e sempre aditivas |

## Como atualizar
1. Copiar os arquivos novos do artefato para `claude/`.
2. Gerar o site: `python3 src/build.py claude site`
3. Commit e push na `main`: a Netlify publica sozinha. Os dados ficam no Supabase e não mudam com a publicação.

## Diferenças da versão hospedada
- Login do mentor por e-mail e senha (Supabase Auth). Só e-mails da tabela `admins` criam conta.
- Portal do Mentorado: o mentorado entra só com o usuário e a senha do portal, sem conta no Claude.
- Google Agenda: botão "Adicionar ao Google Agenda" (a sincronização automática usa o conector do Claude).
- Arquivos no bucket `arquivos` do Supabase, servidos em `/_blob/...` (nomes aleatórios, acessíveis por link).

## ConsultorIA

Assistente de IA em pop-up (botão "ConsultorIA" no portal do mentorado e na plataforma do mentor).

- Servidor: `netlify/functions/consultoria.mjs` (rota `/api/consultoria`), usando o Netlify AI Gateway (Anthropic SDK, sem chave própria; consome créditos da Netlify).
- Isolamento: o mentorado só consegue perguntar se o servidor decifrar o pacote do portal dele com a chave da sessão; a busca na base usa só `escopo = 'livro'` e o id daquele mentorado. O modo mentor exige login de administrador.
- Base de conhecimento: tabela `consultoria_docs` (migração 004). O mentor envia o livro em "Base da ConsultorIA" (rodapé do menu lateral). PDFs, Word e textos enviados nas mentorias e tarefas são indexados automaticamente para o próprio mentorado.
- Variáveis na Netlify: `CONSULTORIA_SECRET` (igual a `consultoria_cfg.segredo`), opcional `CONSULTORIA_MODEL`.

## Mentores convidados

- O administrador master (tabela `admins`) cadastra mentores em "Equipe de mentores" (rodapé do menu) e marca os mentorados de cada um (tabela `mentores`, migração 005).
- O banco (RLS) só entrega ao mentor os documentos dos mentorados liberados: mentorados, canvas, sessões, tarefas, arquivos, orçamentos e registros. Financeiro, contratos, acessos do portal e propostas ficam só com o master.
- O mentor cria a senha em "Sou o mentor · entrar na plataforma" › "Primeiro acesso".
