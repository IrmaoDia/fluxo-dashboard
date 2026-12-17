# Banco de dados

O driver Postgres.js usa `DATABASE_URL` apenas no servidor, sem prepared statements persistentes. As migrations podem usar `MIGRATION_URL` com conexão direta ou session pooler. A URL e o certificado ficam em variáveis privadas. O administrador que aplicar a migration precisa ser o proprietário dos objetos ou fornecer um papel de execução compatível com RLS.

## Estrutura

O schema privado `fluxo` contém um único workspace com UUID fixo para o MVP. Em produção, o papel de execução `fluxo_app` acessa apenas o workspace autorizado pelas políticas de linha. As tabelas usam RLS sem políticas abertas. O schema e as tabelas não concedem acesso a PUBLIC. Mantenha o schema fora da Data API do Supabase. Não distribua a senha ao frontend.

| Tabela | Uso |
| --- | --- |
| workspaces | Preferências JSON, revisão, última autenticação e bloqueio do conector |
| members | Perfil, plataforma e UID do Supabase Auth, com acesso concedido por conta de anúncios |
| portfolios | Nome e ID externo da BM. Cada conta pode pertencer a um portfólio |
| platforms, accounts | Código da plataforma e identificação externa textual da conta |
| products | Tabela antiga preservada para recuperação de históricos e backups |
| categories, tags | Cadastros reutilizáveis e cores |
| rules | Correspondência textual, prioridade e plataforma opcional |
| expenses | Campanha, conta, data, moeda, categoria exclusiva, tags e valor em centavos |
| validations | Proposta de importação, registros originais, erros e prévia por linha |
| batches | Chave de idempotência, período, resultado, duração e estado |
| revisions | Versões anterior e posterior do gasto, ator e vínculo com o lote |
| events, limits | Auditoria e contadores de chamadas MCP |
| migrations | Controle do aplicador local |

No MVP a campanha fica no lançamento, os snapshots usam a coluna de granularidade e as tags ficam em um vetor UUID verificado por trigger. As chaves externas compostas incluem workspace. Cadastros e lançamentos usam arquivamento lógico. Regras de categoria dependem de UUID. Os papéis reservados sales, warm e pending dão continuidade aos indicadores mesmo após renomeações. Mescle categorias personalizadas em uma categoria de destino, preservando as categorias usadas nos indicadores.

## Integridade financeira

- Cada centavo é representado por inteiro. O limite de um gasto é 999999999999 centavos. Valores agregados devem permanecer dentro da faixa inteira segura do JavaScript. A divisão por 100 ocorre para exibição e exportação.
- O gestor pode consultar e editar lançamentos das contas vinculadas a ele. O servidor determina o perfil pelo UID da sessão e verifica os vínculos a cada operação. O campo `owner_id` identifica os cadastros pessoais em categorias, tags, regras e portfólios. As preferências e a autorização individual do Claude ficam em `members`. O papel de administrador é exclusivo da configuração privada da aplicação.
- A conta é única por workspace, plataforma e ID externo. Contas com histórico preservam essa chave. O índice único financeiro combina workspace, conta interna, ID externo da campanha, data, moeda e granularidade. Rascunhos e arquivados não participam do índice nem dos totais.
- Valores diários importados exigem ID da campanha. Gastos manuais sem esse ID representam itens avulsos. A importação bloqueia a coincidência com gastos sem ID na mesma conta, moeda e data para revisão.
- Um snapshot representa a competência, usando o primeiro dia do mês. Sem ID da campanha cobre a conta inteira. Com ID cobre aquela campanha. O serviço rejeita sobreposições com dados diários na mesma dimensão. O painel inclui snapshots apenas em intervalos que cobrem o mês completo. Nunca reparte um acumulado entre dias.
- Os valores enviados substituem os anteriores. Ausências no lote não alteram outros lançamentos. Duas linhas para a mesma chave no lote impedem a confirmação. A classificação manual é preservada por padrão.
- Toda escrita passa pelo bloqueio transacional da linha do workspace. A prévia válida é associada ao ator e à revisão, expira em 30 minutos e não grava despesas. Alterações concorrentes exigem revalidação. A confirmação cria o lote e executa as gravações em savepoint. Uma falha reverte as gravações financeiras e pode registrar o estado Falha. Uma interrupção do próprio banco pode impedir esse registro. Processando ocorre dentro da transação e não é exposto como progresso em tempo real.
- Uma nova importação com os mesmos dados ignora itens inalterados. Repetir validação e chave devolve o lote existente. Apenas lotes concluídos podem ser desfeitos. Qualquer revisão posterior bloqueia a reversão inteira. Lançamentos novos são arquivados e versões anteriores são recuperadas. Cadastros auxiliares ficam preservados. Antes de reimportar uma chave arquivada, revise e restaure o lançamento.
- O administrador pode excluir sincronizações. O gestor pode excluir seus próprios lotes enquanto todos os lançamentos continuam sob sua gestão. O servidor confere a quantidade e as versões dos lançamentos do lote na mesma transação. Ele restaura os registros alterados, apaga os criados e remove as revisões associadas, o lote e sua validação. A auditoria da ação permanece. Se dois lotes modificaram o mesmo lançamento, exclua primeiro o mais recente.

## Migrations e backup

Execute `npm run db:migrate` em um banco dedicado. O script cria o schema, obtém um advisory lock e aplica em ordem os arquivos ainda ausentes de `fluxo.migrations`. Se usar o Supabase CLI para aplicar SQL, mantenha um único fluxo de migrations por ambiente, pois os históricos são distintos. Nunca reaplique o SQL inicial por cima das tabelas.

O backup do gestor contém apenas os dados disponíveis no painel pessoal, com revisões das contas vinculadas e validações dos próprios lotes disponíveis. Para o administrador, Configurações → Exportar backup gera JSON dos registros do workspace, validações, versões e auditoria. Armazene de forma privada. Para recuperação integral, complemente com backup nativo do PostgreSQL ou do provedor. A interface não restaura arquivos de backup.
