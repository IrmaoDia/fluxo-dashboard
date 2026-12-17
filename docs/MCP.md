# Servidor MCP do Fluxo

O endpoint `/api/mcp` usa Streamable HTTP sem estado, com resposta JSON. O servidor instancia o SDK oficial TypeScript por requisição. A versão instalada do SDK negocia o protocolo até 2025-11-25. Não foi validada a interoperabilidade com clientes que exijam exclusivamente revisões posteriores.

## Transporte e proteção

O servidor anuncia metadados RFC 9728 em `/.well-known/oauth-protected-resource/api/mcp` e `/.well-known/oauth-protected-resource`. O recurso canônico deve ser a URL HTTPS completa do endpoint. GET sem token devolve 401 e WWW-Authenticate quando configurado. Sem configuração retorna 503. GET autenticado retorna 405, pois a aplicação não abre um stream independente. Use POST com o SDK, aceitando application/json e text/event-stream.

A autorização OAuth com PKCE S256 ocorre entre o cliente e o provedor. O Fluxo valida assinatura RS256 ou ES256 via JWKS fixo, emissor, audiência, expiração, emissão, cliente, sujeito autorizado e escopos. Aceita um único usuário administrativo do provedor. O token só é aceito no cabeçalho Bearer. O bloqueio em Integrações recusa o cliente imediatamente. Para invalidar tokens no emissor, revogue também a sessão e a concessão no provedor antes de reativar.

Com Supabase, a descoberta anuncia o escopo padrão `email`. A permissão para as 17 ferramentas depende também da assinatura, da audiência exclusiva do MCP, do cliente Claude cadastrado, da identidade do administrador e do papel `authenticated`. A tabela mostra as permissões internas. Com um emissor externo, elas vêm dos escopos do token.

| Ferramentas | Escopos |
| --- | --- |
| consultar_estrutura | accounts:read, categories:read, products:read |
| listar_contas / cadastrar_conta | accounts:read / accounts:write |
| listar_categorias, listar_tags / criar_categoria, criar_tag | categories:read / categories:write |
| listar_produtos / cadastrar_produto | products:read / products:write |
| validar_importacao, importar_gastos | expenses:write, accounts:write, products:write, categories:write, imports:read |
| consultar_gastos, listar_pendencias | expenses:read |
| atualizar_gasto | expenses:write |
| consultar_relatorio, comparar_periodos | reports:read |
| consultar_importacao | imports:read |

Os escopos de escrita de cadastros no fluxo de importação permitem a criação de contas, produtos e tags na confirmação. A validação não cria esses cadastros. Não há ferramenta de SQL ou exclusão permanente. Os parâmetros de consulta usam UUIDs internos. A importação recebe IDs externos textuais. A versão é obrigatória na edição individual.

## Exemplo de validação

Exemplo para teste, sem inserção automática. Envie os seguintes argumentos a `validar_importacao` após consultar a estrutura.

~~~json
{
  "source": "claude_mcp",
  "external_source": "meta_ads",
  "granularity": "daily_campaign",
  "period_start": "2026-11-01",
  "period_end": "2026-11-30",
  "currency": "BRL",
  "timezone": "America/Sao_Paulo",
  "records": [{
    "date": "2026-11-01",
    "platform": "meta_ads",
    "account_external_id": "001",
    "account_name": "Conta de teste",
    "campaign_external_id": "002",
    "campaign_name": "[VENDAS] Exemplo",
    "category": "Vendas",
    "product_name": "Oferta de teste",
    "amount_minor": 125050,
    "currency": "BRL",
    "tags": ["Exemplo"]
  }]
}
~~~

Use `monthly_snapshot` para fontes acumuladas. O campo `date` deve ficar dentro do intervalo enviado. A competência é normalizada no banco. Confira os campos `errors`, `duplicates`, `pending_classification`, `valid`, `existing`, `items` e `totals`. O valor de `overwrite_manual` é falso por padrão. Só habilite com autorização expressa. Uma categoria desconhecida ou regras de igual prioridade com destinos distintos geram pendência.

Para confirmar, substitua o UUID abaixo pelo `validation_id` retornado e gere uma chave estável para o pedido.

~~~json
{"validation_id":"00000000-0000-4000-8000-000000000002","idempotency_key":"teste-2026-11-parte-01"}
~~~

Exemplo ilustrativo de retorno de `importar_gastos`:

~~~json
{"success":true,"import_id":"00000000-0000-4000-8000-000000000003","status":"Concluído","received":1,"created":1,"updated":0,"unchanged":0,"errors":0,"duplicates":0,"pending_classification":0,"totals":{"BRL":125050}}
~~~

Para `consultar_relatorio` use `{"from":"2026-11-01","to":"2026-11-30","currency":"BRL","group":"Categoria"}`. A resposta contém `items` e `total_minor`. Para `comparar_periodos` envie também `previous_from` e `previous_to`. Para `consultar_gastos` use `page` a partir de 1 e `page_size` de 1 a 100. Os filtros opcionais `account_id`, `category_id`, `product_id`, `platform`, `tag` e `source` são listas.

## Limites e erros

Limite de 1 MiB de JSON, 500 linhas por lote, uma moeda e granularidade por envio. Confirme um lote antes de validar o seguinte. Use o mesmo par de chave e ID em tentativas após falha de transporte. O limite de chamadas é 600 por minuto no endpoint e 120 por minuto por identidade. O serviço registra a ferramenta, ator pseudonimizado e decisão de escopo. Tokens nunca entram no histórico.

401 indica token ausente ou inválido, 403 indica origem, escopo ou identidade sem acesso, 413 indica excesso de tamanho e 429 pede espera. Confira `isError` do SDK e `success` do resultado. Em caso de prévia expirada ou revisão alterada, valide outra vez. Erros de dados impedem a confirmação do lote inteiro.

O teste em `tests/mcp.test.ts` inicia um servidor HTTP local temporário e usa o cliente oficial com tokens efêmeros assinados. A chave pública é injetada no teste. A emissão OAuth, a busca remota do JWKS e o login do Claude requerem validação externa. Consulte a [especificação de autorização](https://modelcontextprotocol.io/specification/latest/basic/authorization) e o [SDK oficial](https://github.com/modelcontextprotocol/typescript-sdk).
