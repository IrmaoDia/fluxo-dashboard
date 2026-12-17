# Entrega do Fluxo

A aplicação está em [127.0.0.1:3000](http://127.0.0.1:3000). Na pasta do projeto, use `npm.cmd run local` para iniciar novamente. Em um computador novo, execute `npm.cmd ci` antes. Consulte o [README](../README.md) para requisitos, comandos e estrutura.

## O que foi implementado

| Área | Entrega |
| --- | --- |
| Visão geral | Indicadores clicáveis, comparação, distribuição, plataformas, contas, lançamentos e filtros por moeda, intervalo, origem e cadastros |
| Operação | Inclusão manual, arquivamento, restauração, edição em lote, rascunhos, revisão e importação por CSV ou XLSX |
| Cadastros | Gestores, portfólios empresariais, contas, categorias, tags, regras com prioridade e teste de classificação |
| Relatórios | Gráfico com agrupamentos, comparação e impressão em PDF pelo navegador |
| Sincronização | Prévia, identificação de duplicidades, transação, histórico, idempotência, reversão e exclusão com conferência de versões |
| Integração | Servidor Streamable HTTP do SDK oficial, 15 ferramentas, autenticação JWT, metadados, escopos, auditoria e bloqueio do conector |
| Configurações | Preferências do workspace, exibição, classificação automática e backup JSON |

A referência de design foi analisada pelas capturas enviadas. A identidade visual é própria. Veja o [painel de desktop](painel.png) e a [versão móvel](celular.png).

A implementação combina Next.js App Router, React, TypeScript estrito, Tailwind CSS, componentes próprios com Radix, Lucide, Recharts, TanStack Table, React Hook Form, Zod e PostgreSQL. No modo privado, o Supabase Auth autentica o administrador e os usuários. Cada gestor tem o painel completo para contas criadas por ele ou vinculadas pelo administrador. A visão consolidada da equipe é exclusiva do administrador.

## Verificação local

| Verificação | Resultado |
| --- | --- |
| TypeScript e build de produção | Aprovados |
| Vitest | 20 testes aprovados, incluindo autorização com sessões simuladas |
| Playwright com Chromium | 7 testes aprovados |
| npm audit | Nenhuma vulnerabilidade conhecida reportada nesta execução |
| Cliente oficial MCP em loopback | 15 ferramentas, autenticação assinada de teste, escopos, validação, gravação idempotente e relatório |
| Base principal | Sem gastos, contas ou importações de teste |

A cobertura inclui o acumulado de R$ 10 mil, R$ 15 mil e R$ 22 mil, com saldo final de R$ 22 mil, reenvio simultâneo, sobreposição diária e mensal, classificação manual, reversão e falha transacional. O navegador verificou larguras de 390, 768, 1280, 1366, 1440 e 1920 px. Os testes de upload automatizados cobrem CSV. A exportação cobriu CSV e XLSX. A entrada XLSX e a impressão física precisam de conferência com os arquivos e dispositivos do ambiente final.

## Dependências externas e próximos passos

1. A base ativa é PostgreSQL local persistente. [Configure o Supabase e a Vercel](DEPLOYMENT.md) com o banco dedicado, domínio e proteção do painel. Os dados locais não são copiados automaticamente.
2. [Cadastre o cliente OAuth com PKCE](CLAUDE_SETUP.md) no emissor, com um administrador autorizado, audiência do recurso e escopos. O conector está fechado até receber configuração válida.
3. Faça uma consulta real no Claude, depois importe um período pequeno via conector do Facebook já existente. Confira o total, o histórico e a revogação. Esse fluxo externo segue pendente.
4. Antes de aumentar o volume, valide desempenho. O painel carrega os dados do workspace em memória. As importações aceitam até 500 registros e 1 MiB de JSON por lote. O SDK instalado negocia revisões até 2025-11-25. Veja [limites e contratos](MCP.md).
