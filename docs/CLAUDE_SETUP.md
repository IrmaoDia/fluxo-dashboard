# Conectar ao Claude

O Claude acessa servidores remotos pela infraestrutura da Anthropic. O endereço local do painel serve apenas para desenvolvimento. É necessário um domínio HTTPS alcançável pelo conector, um provedor OAuth e um projeto de banco configurado. Não é preciso uma chave da API da Anthropic. Consulte o [guia oficial dos conectores personalizados](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp).

## Autorizar um único administrador

O caminho previsto é **cliente OAuth próprio pré-registrado**. Um provedor OIDC como Keycloak pode assumir a emissão de tokens e o PKCE. Este roteiro precisa ser confirmado no provedor escolhido. Consulte [o manual administrativo do Keycloak](https://www.keycloak.org/docs/latest/server_admin/index.html) e [os endpoints OIDC](https://www.keycloak.org/securing-apps/oidc-layers).

1. Publique o projeto MCP em modo `mcp` conforme o [guia de implantação](DEPLOYMENT.md). Defina `MCP_RESOURCE` nos dois projetos com a URL HTTPS canônica terminada em `/api/mcp`, sem barra final ou parâmetros.
2. Crie um cliente OIDC dedicado para o Claude. Habilite Authorization Code com PKCE obrigatório S256. Desabilite concessões de senha e implícita. Cadastre exatamente o retorno `https://claude.ai/api/mcp/auth_callback`. Se usar um cliente confidencial, guarde o segredo no cadastro de conexão do Claude.
3. Disponibilize a descoberta do emissor em HTTPS, incluindo authorization_endpoint, token_endpoint, jwks_uri e suporte a S256. Copie os valores exatos de issuer e jwks_uri do documento de descoberta para `OAUTH_ISSUER` e `OAUTH_JWKS_URL`. O emissor precisa aceitar a indicação de recurso do cliente MCP. Habilite rotação de refresh tokens e suporte a offline_access se quiser renovação de sessão.
4. Configure o token **de acesso** com assinatura RS256 ou ES256. Use um mapeador de audiência para incluir a URL completa de `MCP_RESOURCE` em `aud`. No Keycloak, configure Audience com Included Custom Audience e habilite a inclusão no access token. Inclua `scope` como lista separada por espaços. O identificador do cliente deve estar em `azp` ou `client_id`.
5. Cadastre os escopos descritos no [contrato](MCP.md). No Keycloak, marque a inclusão deles no escopo do token, associe-os apenas ao cliente dedicado e revise quais estarão disponíveis por padrão. Para importar, conceda também a escrita de cadastros. Para consulta, restrinja aos escopos de leitura necessários.
6. Preencha `OAUTH_CLIENT_ID` com o ID registrado e `OAUTH_SUBJECT` com o `sub` estável do administrador nesse cliente. Nunca use o e-mail como substituto sem confirmar a claim. Defina o mesmo conjunto de variáveis no painel e no projeto MCP. Reinicie os serviços após alterar as configurações.

## Conectar e validar

1. Em **Integrações**, confira a URL e use **Testar servidor**. Uma resposta 401 indica que a rota exige autenticação. A página só indica autorização após chamada autenticada.
2. No Claude, acesse Conectores e adicione um conector personalizado. Em planos gerenciados, o proprietário pode precisar adicionar o conector para a organização primeiro.
3. Cole a URL completa, selecione OAuth e a opção de usar o próprio cliente OAuth. Informe o ID e, se emitido, o segredo do cliente. Autorize com o administrador cadastrado.
4. Peça “Use o Fluxo para consultar a estrutura, listar as plataformas e conferir as categorias. Não grave dados.” Confira o horário da última chamada no painel.
5. Habilite o conector do Facebook que você já utiliza. Peça “Consulte no Facebook os gastos de uma conta em um único dia. Separe por campanha, mantenha os IDs como texto e envie a prévia ao Fluxo com validar_importacao. Mostre a moeda, os centavos, as pendências e o total. Aguarde minha confirmação.”
6. Confira o total na fonte. Para confirmar, diga “Importe o lote validado no Fluxo com uma chave de idempotência estável e consulte o resultado da importação.” Confira o ID no histórico e selecione a mesma moeda e período no painel. Peça a repetição com a mesma chave e ID para verificar que o total não mudou.
7. Para uma fonte que entregue apenas o acumulado, peça “Use monthly_snapshot na mesma competência e dimensão. Não distribua os valores por dia. Valide o lote antes de confirmar.” Não misture esse envio com totais diários sobrepostos.

## Diagnóstico

- Servidor indisponível pode indicar erro de DNS, TLS, bloqueio de infraestrutura ou indisponibilidade do banco. Teste metadados e endpoint separadamente.
- Com 503, confira as variáveis HTTPS do MCP e a conexão ao banco. Com 401 após a autorização, verifique expiração, emissor, audiência e JWKS. Com 403, confira identidade, escopos e revogação.
- Se um provedor emitir somente tokens opacos, configure access tokens JWT ou adapte a validação para introspecção antes de usar esse provedor.
- Em caso de revogação, bloqueie o acesso no painel, desconecte no Claude e invalide as concessões no emissor. Nunca cole tokens, senhas ou chaves do Supabase em prompts.
- A validação automatizada local não inclui o login real do Claude nem o provedor OAuth remoto. Registre o resultado desse teste externo separadamente.
