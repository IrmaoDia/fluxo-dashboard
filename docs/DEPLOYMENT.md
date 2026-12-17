# Publicação privada e MCP por HTTPS

O modo padrão é local. A recomendação para este MVP é separar dois projetos Vercel a partir do mesmo código e do mesmo banco. Não foi executado deployment externo.

## Supabase

1. Crie um projeto PostgreSQL dedicado. Guarde a senha do banco em um gerenciador de segredos. A aplicação se conecta diretamente pelo driver, sem precisar de uma service role key no navegador.
2. No painel Connect, copie as strings reais da conexão direta ou session pooler para migrations e do transaction pooler para a execução serverless. Respeite o nome de usuário indicado em cada uma e codifique caracteres especiais na senha. Veja [conexões no Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres).
3. Use `MIGRATION_URL` e `DATABASE_URL` em ambiente seguro. O driver exige validação de certificado para hosts externos. Se necessário, preencha `DATABASE_CA` com a CA PEM do projeto, usando `\n` nas quebras. Não use parâmetros na URL que desativem a validação SSL.
4. Confira o destino e execute `npm.cmd run db:migrate` uma vez para cada versão nova. O runtime não precisa de `MIGRATION_URL`. Confira as tabelas privadas, RLS e a ausência de contas e despesas iniciais conforme [DATABASE.md](DATABASE.md). Não exponha o schema fluxo pela API de dados. Em produção prefira um papel de execução dedicado, com concessões e políticas mínimas para o workspace. O modelo inicial funciona com o proprietário dos objetos no servidor.
5. A troca de URL não migra dados do banco local. Caso já haja registros reais, planeje a transferência com backup e conferência dos totais por moeda.

## Vercel

Use Node 24, preset Next.js, instalação com `npm ci` e build `npm run build`. Não envie .env.local, .local, logs ou backups. Não execute db:local na Vercel. Use ambientes e bancos independentes para prévias e produção. Configure os domínios antes de efetuar os testes de OAuth.

| Variável | Painel | Conector |
| --- | --- | --- |
| FLUXO_MODE | private | mcp |
| APP_URL | Origem HTTPS exata do painel sem barra final | Mesma origem do painel |
| DATABASE_URL | Pooler do projeto | Mesmo pooler |
| MCP_RESOURCE | URL HTTPS canônica até /api/mcp | Mesmo valor |
| OAUTH_ISSUER, OAUTH_JWKS_URL | Dados do provedor | Mesmos valores |
| OAUTH_CLIENT_ID, OAUTH_SUBJECT | Cliente e administrador | Mesmos valores |
| DATABASE_CA | Quando exigida | Mesmo certificado |

**Painel** — Antes de habilitar o modo private e adicionar dados, configure proteção na infraestrutura para o domínio de produção, previews, URLs alternativas e endpoints administrativos. Use [Vercel Authentication e Deployment Protection](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication) com cobertura do domínio em seu plano ou um proxy privado que impeça acesso direto à origem. Sem essa proteção, mantenha o painel em loopback. A validação do Host e Origin pela aplicação não autentica a pessoa. Se não for possível proteger a produção no plano contratado, preserve o painel local e publique apenas o projeto MCP.

**Conector** — Com `FLUXO_MODE=mcp`, as telas retornam 404 e `/api/admin` retorna 403. O Claude precisa acessar a rota `/api/mcp` e os metadados OAuth sem o login da hospedagem. O endpoint exige token e o provedor OAuth faz a autenticação. Preserve os cabeçalhos Authorization, WWW-Authenticate, Accept e MCP-Protocol-Version. O código limita a execução a 60 segundos. Reduza o lote se a conexão ao banco tiver alta latência. Posicione a função perto do banco.

## Verificação em ambiente externo

- Em janela anônima, confirme que o domínio do painel e /api/admin exigem proteção de infraestrutura. Teste também o domínio padrão da Vercel.
- No domínio MCP teste a raiz, /api/admin e os dois endpoints de metadados. Confirme HTTPS, recurso e emissor. Sem token, /api/mcp deve responder 401 com o desafio Bearer após a configuração.
- Siga [CLAUDE_SETUP.md](CLAUDE_SETUP.md), confira o histórico e teste revogação. Nunca marque a integração como validada apenas com um teste de disponibilidade.
- Teste exportação e recuperação de backups em um banco isolado antes de aceitar dados operacionais.
