# Fluxo • Progresso

- [x] Inspecionar pasta (vazia), briefing, capturas WorkSphere e guias oficiais.
- [x] Fundação com Next.js App Router, TypeScript estrito e tokens de marca.
- [x] Painel responsivo, rotas, gráficos e filtros.
- [x] PostgreSQL local e migrations compatíveis com Supabase.
- [x] Serviços financeiros compartilhados, cadastros, relatórios e importação transacional.
- [x] MCP Streamable HTTP, validação de tokens OAuth e integração no painel.
- [x] Testes locais, inspeção visual, build e documentação.
- [ ] Ambiente externo privado, provedor OAuth e validação pelo Claude (dependem de acesso externo).

## Arquitetura
O painel e o MCP chamam os mesmos serviços no servidor. As escritas são serializadas pelo workspace. As tabelas ficam em schema privado. A instalação local usa PostgreSQL persistente em loopback. A publicação separa painel privado do endpoint MCP.
