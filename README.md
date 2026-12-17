# Fluxo

Painel administrativo em português para investimentos em tráfego pago. A instalação local abre a visão geral diretamente. Na Vercel, use o [guia de configuração do Supabase e do login](docs/DEPLOYMENT.md). A instalação começa sem dados financeiros. O serviço MCP usa OAuth separado do painel.

## Iniciar no computador

Use o Node.js 24 LTS e npm. A configuração local foi testada no Windows x64. Na pasta do projeto, execute em PowerShell:

~~~powershell
npm.cmd ci
npm.cmd run local
~~~

Abra [o painel local](http://127.0.0.1:3000). Neste computador as dependências já estão instaladas. Se o painel estiver no ar, basta abrir o link. O comando local detecta se a porta já está em uso. Use Ctrl+C no terminal que iniciou o processo para encerrá-lo.

Na primeira execução o script cria uma senha aleatória em `.env.local` e um cluster PostgreSQL 17 persistente em `.local/pg`, restrito a 127.0.0.1 na porta 55437. Ele aplica as migrations e cria também o banco isolado `fluxo_test`. Preserve esses arquivos e faça backup antes de mudar de máquina ou atualizar o PostgreSQL. O usuário local do Windows precisa de permissão para executar os binários. Para executar em duas janelas, use `npm.cmd run db:local` na primeira e `npm.cmd run dev` na segunda.

Para usar Supabase, guarde o arquivo local fora da pasta, configure um novo `.env.local` a partir de `.env.example` e siga [o guia de implantação](docs/DEPLOYMENT.md). Use `npm.cmd run db:migrate` e `npm.cmd run dev`. O banco local e o Supabase são destinos independentes.

## Primeiro uso

1. Cadastre uma conta em **Contas de anúncios**. O ID externo é texto.
2. Em **Tags**, configure regras como contém `[VENDAS]`, categoria Vendas e prioridade 10. Teste antes de importar. Sem regra ou categoria informada, o gasto fica pendente.
3. Use **Novo lançamento** ou abra **Lançamentos → Importar arquivo** e baixe o modelo. Os arquivos aceitos são CSV e XLSX. Em Excel, mantenha IDs como texto e centavos inteiros. Use uma moeda e uma granularidade por lote.
4. Ajuste o período e a moeda no painel. Os totais separam BRL, USD e EUR. Em **Relatórios** use Imprimir / PDF para salvar via diálogo do navegador. Gastos operacionais abrangem o conjunto de gastos fora de vendas.
5. Para enviar gastos pelo Claude, consulte [a configuração do conector](docs/CLAUDE_SETUP.md). Nenhuma chave da API Anthropic é necessária.

## Gestores e portfólios

No site, selecione **Criar conta** e informe o nome de usuário, o e-mail, a senha, o perfil e a plataforma. O gestor usa o painel completo para trabalhar com suas contas e lançamentos, inclusive rascunhos e arquivados. Pode cadastrar contas da sua plataforma, importar arquivos, organizar tags, categorias e regras, ver relatórios e exportar seus dados. Novas contas já ficam vinculadas ao gestor. O perfil Outro não recebe acesso financeiro. O modo local continua administrativo e só atende em loopback.

- O gestor cadastrado aparece no ranking mesmo com saldo zero. O administrador usa o lápis em **Investimento por gestor** ou **Configurações → Gestores e usuários**. Confira o identificador com o gestor antes de selecionar as contas. O vínculo permite consultar e editar os gastos da conta, inclusive os anteriores. Para transferir uma conta, remova o vínculo anterior primeiro.
- Em **Configurações → Seus portfólios empresariais**, informe o nome e o ID empresarial da BM, selecione as contas da Meta e salve. Esses vínculos organizam o painel localmente. Desmarcar preserva o acesso do gestor e os dados no provedor.
- Somente o administrador acompanha toda a equipe e atribui contas. No painel administrativo, use **Filtros → Gestor** para consultar um gestor, todos ou as contas sem responsável.

## Histórico de sincronizações

O lote mais recente aparece primeiro. Abra os detalhes para conferir os dados. **Desfazer importação** mantém o histórico e arquiva os lançamentos criados. **Excluir sincronização** pede confirmação e apaga definitivamente o lote, sua prévia e os lançamentos criados por ele. Os lançamentos atualizados voltam aos valores anteriores. Contas e tags são preservadas. Se houver uma edição posterior em um dos lançamentos afetados, a exclusão inteira é bloqueada.

## Estrutura e tecnologias

- `src/app` reúne App Router, handlers do painel, MCP e metadados.
- `src/components` contém as telas, formulários, gráficos, tabelas e componentes compartilhados. A base usa React, TypeScript estrito, Tailwind CSS, Radix Dialog, Lucide, Geist, React Hook Form, TanStack Table e Recharts.
- `src/config/brand.ts`, `public/fluxo.svg` e os tokens de `src/app/global.css` controlam a identidade visual. As cores das categorias são editáveis no banco.
- `src/lib` contém contratos Zod, cálculo monetário, filtros e o servidor do SDK oficial MCP.
- `src/services` implementa transações, importação, revisões e persistência em PostgreSQL. [Estrutura e integridade](docs/DATABASE.md).
- `supabase/migrations` contém o SQL versionado. `scripts` contém a inicialização e o seed opcional.
- `tests` contém Vitest e Playwright. Consulte [TASKS.md](TASKS.md) para o estado da entrega e [ROADMAP.md](docs/ROADMAP.md) para futuras versões.

## Comandos de verificação

Com o cluster local ativo, use:

~~~powershell
npm.cmd run check
npm.cmd test
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
npm.cmd audit
~~~

Playwright inicia o build na porta 3101. As suítes usam a base `fluxo_test`. Os testes de integração geram registros com IDs únicos e preservam os dados de rodadas anteriores. `npm.cmd run seed` é opcional e escreve exclusivamente nessa base local. Para inspecioná-la com o build pronto, use `node scripts/e2e.mjs` e acesse a porta 3101. Encerre antes de rodar o Playwright. `npm.cmd start` inicia a versão compilada em loopback na porta 3000.

## Limites do MVP

O painel é destinado a um workspace privado com um administrador. O modo local dispensa login e só deve rodar em loopback. O modo privado exige login pelo Supabase e verifica o UID autorizado no servidor. A interface carrega os registros do workspace em memória, usa paginação local e consulta a versão a cada 15 segundos em aba visível. O objetivo é validar volumes moderados. Antes de escalar, passe consultas e agregações do painel para paginação no servidor. A integração com o Facebook ocorre no Claude. A autenticação externa e o caminho real Claude → Fluxo dependem de publicação e autorização. Veja [o contrato do MCP](docs/MCP.md).
