# Publicação privada e MCP por HTTPS

O painel usa Supabase Auth para o login e PostgreSQL para os dados. O Claude pode usar `/api/mcp` no mesmo projeto Vercel em modo `private`. Se a infraestrutura bloquear chamadas externas, use um projeto separado para o MCP.

## Supabase

Em **Authentication → Users**, crie ou selecione a conta de e-mail e senha do administrador. Copie o **User UID** para `SUPABASE_ADMIN_ID`. Somente esse UID tem acesso administrativo. O painel exige que o Supabase reconheça a conta como confirmada. O cadastro público aceita Gestor ou Outro e nunca promove administradores.

Aplique as migrations com permissão para criar o gatilho de cadastro em `auth.users`. Use a URL de produção como Site URL do Supabase. Em Authentication, deixe **Confirm Email** desativado para permitir entrada imediata. O Supabase marca o endereço como confirmado automaticamente. Antes de vincular contas, valide a identidade do gestor e seu identificador por um canal conhecido, pois o cadastro não comprova a posse do endereço. Configure [SMTP próprio](https://supabase.com/docs/guides/auth/auth-smtp) para enviar links de recuperação a usuários externos.

Em **Connect**, copie a URL do projeto e a chave pública `sb_publishable_…`. Nunca coloque senha, chave secreta ou URL PostgreSQL em variáveis `NEXT_PUBLIC_*`.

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
| NEXT_PUBLIC_SUPABASE_URL | URL HTTPS do projeto Supabase | Mesma URL com OAuth Supabase |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | Chave pública do mesmo projeto | Dispensável |
| SUPABASE_ADMIN_ID | User UID do administrador | Mesmo UID com OAuth Supabase |
| DATABASE_URL | Pooler do projeto | Mesmo pooler |
| MCP_RESOURCE | URL HTTPS canônica até /api/mcp | Mesmo valor |
| OAUTH_ISSUER, OAUTH_JWKS_URL | Dados do provedor | Mesmos valores |
| OAUTH_CLIENT_ID, OAUTH_SUBJECT | Cliente e administrador | Mesmos valores |
| DATABASE_CA | Quando exigida | Mesmo certificado |

**Painel** — Em **Environment Variables**, selecione **Production**, salve as seis primeiras variáveis da tabela e faça **Redeploy**. As variáveis públicas entram no build. As variáveis MCP e OAuth servem apenas para a integração com o Claude. No modo privado, o proxy renova os cookies. A página e a API consultam o Supabase para validar a sessão. A API exige o domínio exato de `APP_URL` e valida a origem nas alterações. Como proteção adicional, você pode usar [Deployment Protection](https://vercel.com/docs/deployment-protection).

Se o login recusar a senha, abra **Esqueci minha senha** e use o link recebido no mesmo navegador em que iniciou a recuperação. A redefinição mantém o identificador e as permissões do usuário.

Se aparecer **Configuração pendente**, confira o modo, a URL do painel, o UID e as duas variáveis públicas. **Endereço indisponível** indica um domínio diferente do configurado. **Banco de dados pendente** indica que o administrador entrou e falta `DATABASE_URL`. O banco local em 127.0.0.1 não é acessível pela Vercel.

**Conector** — Com `FLUXO_MODE=mcp`, as telas retornam 404 e `/api/admin` retorna 403. O Claude precisa acessar a rota `/api/mcp` e os metadados OAuth sem o login da hospedagem. O endpoint exige token e o provedor OAuth faz a autenticação. Preserve os cabeçalhos Authorization, WWW-Authenticate, Accept e MCP-Protocol-Version. O código limita a execução a 60 segundos. Reduza o lote se a conexão ao banco tiver alta latência. Posicione a função perto do banco.

## Verificação em ambiente externo

- Em janela anônima, confirme que o painel mostra o login e `/api/admin` responde 401. Teste a conta autorizada e o botão **Sair**. Confira que URLs alternativas não abrem os dados.
- No domínio MCP teste a raiz, /api/admin e os dois endpoints de metadados. Confirme HTTPS, recurso e emissor. Sem token, /api/mcp deve responder 401 com o desafio Bearer após a configuração.
- Siga [CLAUDE_SETUP.md](CLAUDE_SETUP.md), confira o histórico e teste revogação. Nunca marque a integração como validada apenas com um teste de disponibilidade.
- Teste exportação e recuperação de backups em um banco isolado antes de aceitar dados operacionais.
