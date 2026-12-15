# Gerenciador de Finanças

API REST para controle de finanças pessoais (categorias, transações de receita/despesa e usuários com login JWT)
e o front-end Angular que a usa. No front existem o login, o cadastro, o Início (o resumo do mês, com as despesas
por categoria) e as telas de transações, de contas e de categorias (ver [Front-end](#front-end-angular)). Para usar em casa
(Docker, HTTPS pelo Tailscale e backup), ver [Rodar em casa](#rodar-em-casa-docker-https-e-backup).

## Stack

- Java 21, Spring Boot 4.1 (Web, Data JPA, Validation, Security, Actuator só com o health), Maven (wrapper `./mvnw`)
- Swagger UI / OpenAPI com springdoc-openapi 3.2 (só no desenvolvimento)
- JWT com jjwt 0.11.5 (HS256), senhas com BCrypt
- PostgreSQL 16 via Docker Compose, schema versionado com Flyway (`ddl-auto=validate`)
- Em casa: imagens Docker da API e do front, nginx (sem root), HTTPS pelo `tailscale serve`, backup com
  `pg_dump` + gpg + rclone (Google Drive) agendado pelo systemd
- Lombok
- Testes de integração com JUnit 5, MockMvc e Testcontainers (PostgreSQL 16)
- Front-end: Angular 22 (componentes standalone, signals, formulários reativos tipados), Angular Material,
  Node 24; testes com Vitest

## Estrutura

```
.github/workflows/ci.yml   # CI: back (./mvnw verify) e front (build + testes) em cada PR e push na main
docker-compose.yml         # PostgreSQL 16 de desenvolvimento (banco "financas", só em 127.0.0.1:5432)
casa/                      # rodar em casa: compose (banco + API + nginx), scripts de backup/atualização, timer
backend-financas/          # API Spring Boot
  Dockerfile               # imagem da API (usada pelo casa/compose.yaml)
  .env.example             # modelo do .env (segredos locais, fora do Git)
  src/main/resources/db/migration/   # migrations Flyway (V1 a V9)
frontend-financas/         # front-end Angular
  Dockerfile, nginx/       # imagem do front: build do Angular servido pelo nginx, que repassa /api para a API
  proxy.conf.json          # em desenvolvimento, repassa /api para a API (:8080)
  src/app/core/            # autenticação, interceptors, erros da API, pt-BR
  src/app/layout/          # moldura das telas de quem está logado (barra do topo, menu)
  src/app/compartilhado/   # peças comuns às telas (campo de dinheiro, diálogos, datas e meses, navegação de mês,
                           # aviso de alterações)
  src/app/dados/           # chamadas à API (transações, resumo, contas, categorias)
  src/app/paginas/         # telas (login, cadastro, início, transações, contas, categorias)
```

## 1. Configurar o `.env`

O `.env` guarda os segredos locais e é lido tanto pelo backend quanto pelo Docker Compose. Ele **não** vai para o Git.

```bash
cd backend-financas
cp .env.example .env
```

Preencha:

```properties
JWT_SECRET=<saída de: openssl rand -base64 64 | tr -d '\n'>
DB_USER=admin
DB_PASSWORD=<senha do banco>
```

- `JWT_SECRET` precisa ter pelo menos 256 bits (o comando acima gera 512) e ficar em uma linha só.
- `DB_USER`/`DB_PASSWORD` definem o usuário do PostgreSQL **na primeira vez** que o volume do banco é criado. Depois disso,
  trocar o valor no `.env` não muda a senha no banco (veja "Trocar a senha do banco" abaixo).
- Variáveis de ambiente do shell ou da Run Configuration da IDE têm prioridade sobre o `.env`.
- `COOKIE_SEGURO` (opcional, padrão `true`): atributo `Secure` do cookie do refresh token (ver
  [Renovar o token e sair](#renovar-o-token-e-sair)). Com `true`, o navegador só manda o cookie por HTTPS ou para
  `http://localhost`. Para usar a API pelo IP da rede de casa **sem HTTPS** (ex.: `http://192.168.0.10`), coloque
  `COOKIE_SEGURO=false`; senão a sessão não se renova. Sem HTTPS, senha e tokens passam em texto puro pela rede:
  é provisório, até o HTTPS da instalação em casa.

## 2. Subir o banco

Na **raiz** do repositório:

```bash
docker compose --env-file backend-financas/.env up -d
```

O `--env-file` é necessário porque o `.env` fica em `backend-financas/`, e não na raiz. Sem ele, o Compose
para com o erro `required variable DB_USER is missing a value`.

Verificar se está no ar:

```bash
docker exec financas-db pg_isready -U admin -d financas
```

Parar (mantendo os dados): `docker compose --env-file backend-financas/.env stop`.

A porta 5432 fica só em `127.0.0.1`: os outros aparelhos da rede não alcançam o banco de desenvolvimento. (Este é o
banco de desenvolvimento; o de casa é outro, ver [Rodar em casa](#rodar-em-casa-docker-https-e-backup).)

### Trocar a senha do banco

Com o banco no ar, altere a senha no PostgreSQL e depois atualize `DB_PASSWORD` no `.env`:

```bash
docker exec -it financas-db psql -U admin -d financas -c "ALTER USER admin WITH PASSWORD 'nova-senha';"
```

## 3. Rodar a API

Em `backend-financas/` (o banco precisa estar no ar):

```bash
./mvnw spring-boot:run
```

A API sobe em `http://localhost:8080`. O Flyway aplica as migrations na primeira execução
(tabelas `categoria`, `conta`, `transacao`, `usuarios`, `roles`, `usuario_roles`, `refresh_token` e os papéis
`ROLE_USER`/`ROLE_ADMIN`).

> A migration V3 dá um dono (`usuario_id`) a categorias e transações e, para isso, **apaga as categorias e
> transações que já existiam** no banco (eram só dados de teste). Os usuários continuam.
>
> A migration V5 não apaga nada: cria a categoria "Sem categoria" de cada usuário que já existe.
>
> A migration V6 também não apaga nada: cria a conta "Carteira" de cada usuário que já existe e coloca nela as
> transações que ele já tinha. A data do saldo inicial dessa Carteira é a da transação mais antiga do usuário
> (ou a de hoje, se ele não tiver nenhuma), para que essas transações entrem no saldo.
>
> A migration V7 só troca o índice de `transacao.conta_id` por um índice composto `(conta_id, data)`, usado pelo
> cálculo do saldo.
>
> A migration V8 faz o mesmo com `transacao.usuario_id`: o índice vira `(usuario_id, data)`, usado pela listagem
> de transações filtrada por mês ou intervalo.
>
> A migration V9 não apaga nem altera nenhuma linha: acrescenta a transferência e o cartão de crédito
> ([Transferências e cartão de crédito](#transferências-e-cartão-de-crédito)). Cria `transacao.conta_destino_id`
> (chave estrangeira com `ON DELETE RESTRICT` e índice `(conta_destino_id, data)`), deixa `categoria_id` aceitar nulo
> (só na transferência) e cria `CHECK`s para o tipo da transação, para a consistência da transferência e para o
> tipo de conta `CARTAO_CREDITO`.

> Se aparecer `class file version 65.0 ... up to 61.0`, o `java` do terminal não é o 21. Rode com
> `JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ./mvnw spring-boot:run` (ajuste o caminho do seu JDK 21).

### Documentação da API (Swagger)

Com a API rodando pelo `./mvnw spring-boot:run`, abra `http://localhost:8080/swagger-ui.html` (a documentação em
JSON fica em `http://localhost:8080/v3/api-docs`). Para chamar as rotas protegidas:

1. Em `POST /api/auth/login`, "Try it out", preencha usuário e senha e execute.
2. Copie o `token` da resposta, clique em **Authorize** (cadeado no topo) e cole só o token (sem `Bearer `).
3. As outras rotas passam a mandar `Authorization: Bearer <token>`. O token vale 15 minutos; depois, repita o login.

O Swagger **só liga no desenvolvimento**: a chave `financas.swagger.ligado` (variável `SWAGGER_LIGADO`) é `false`
por padrão, e é o `pom.xml` que a liga, só no `spring-boot:run`. No IntelliJ, ponha `SWAGGER_LIGADO=true` nas variáveis
de ambiente da Run Configuration. Desligado (o jar, a imagem de casa, os testes comuns), as rotas do Swagger nem
existem e não são públicas: sem token dão `401`, com token `404`. Em casa ainda há mais duas barreiras: o
`casa/compose.yaml` fixa `SWAGGER_LIGADO=false`, e o nginx só repassa `/api` (o Swagger fica em `/v3/api-docs` e
`/swagger-ui`). A API também não serve arquivos estáticos (`spring.web.resources.add-mappings=false`): sem isso, a
página do Swagger, que vem num webjar, responderia em `/webjars/**` mesmo com o Swagger desligado.

## 4. Testar o login

Cadastrar um usuário (público):

```bash
curl -X POST http://localhost:8080/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"username":"teste","email":"teste@exemplo.com","password":"senha123"}'
# 201 → {"id":1,"username":"teste","email":"teste@exemplo.com","roles":["ROLE_USER"]}
```

No cadastro, o usuário já ganha as próprias categorias padrão: Alimentação, Moradia, Transporte, Saúde, Educação,
Lazer, Salário e Outros, além da "Sem categoria" (ver [Arquivar categoria e "Sem categoria"](#arquivar-categoria-e-sem-categoria)),
e a conta "Carteira" (ver [Contas](#contas)).
Elas são criadas na mesma transação do usuário: se uma parte falhar, nada é gravado.

**Tamanho da senha:** no mínimo 6 caracteres e no máximo **72 bytes** em UTF-8, que é o limite do BCrypt (o
`BCryptPasswordEncoder` recusa senhas maiores). Sem acento, são 72 caracteres; letra com acento ou "ç" conta 2 bytes e
emoji, 4 (37 "ç" já são 74 bytes → `400` no campo `password`). A regra fica em `security/RegraDaSenha` e vale também
para o front e para o [script de redefinir senha](#esqueci-a-senha).

Fazer login e pegar o token (público). O `-c cookies.txt` guarda o cookie do refresh token, como o navegador faria:

```bash
curl -X POST http://localhost:8080/api/auth/login -c cookies.txt \
  -H 'Content-Type: application/json' \
  -d '{"username":"teste","password":"senha123"}'
# 200 → {"token":"eyJ...","tipo":"Bearer","id":1,"username":"teste",...}
#       Set-Cookie: refresh_token=q3W...; Path=/api/auth; Max-Age=604800; ...; Secure; HttpOnly; SameSite=Strict
```

Chamar um endpoint protegido com o token:

```bash
TOKEN=eyJ...   # o valor de "token" da resposta acima
curl http://localhost:8080/api/categorias -H "Authorization: Bearer $TOKEN"
# 200 → [{"id":1,"nome":"Alimentação","arquivada":false,"semCategoria":false}, ...]   (as 9 do cadastro; sem o header: 401)
```

Senha errada no login também retorna `401`.

### Renovar o token e sair

O `token` (access token) vale **15 min** (`financas.app.jwtExpirationMs`) e vai no corpo do login. O **refresh token**
vale **7 dias** (`financas.app.refreshExpirationMs`) e **não** vai no corpo: vai num cookie `refresh_token` que o
navegador guarda e manda sozinho.

| Atributo do cookie | Para quê |
|---|---|
| `HttpOnly` | o JavaScript da página não lê o cookie: um script malicioso (XSS) não rouba o refresh token |
| `SameSite=Strict` | o navegador não manda o cookie em requisições vindas de outro site (CSRF) |
| `Path=/api/auth` | o cookie só vai para `/api/auth/...`, não em toda chamada da API |
| `Max-Age=604800` | 7 dias; cada refresh manda um cookie novo |
| `Secure` | só por HTTPS (ou `localhost`); desligável com `COOKIE_SEGURO=false` (ver [o `.env`](#1-configurar-o-env)) |

Para pegar um access token novo sem logar de novo (é o que o front faz ao recarregar a página, já que ele guarda o
access token só em memória):

```bash
curl -X POST http://localhost:8080/api/auth/refresh -b cookies.txt -c cookies.txt -H 'X-Financas: 1'
# 200 → mesmo corpo do login, com um token novo, e um Set-Cookie com um refresh token novo
```

- **Sem corpo:** o refresh token vem do cookie. Sem cookie: `401`.
- **Cabeçalho `X-Financas` obrigatório** em `/refresh` e `/logout` (qualquer valor; sem ele, `403`). Uma página de
  outro lugar não consegue acrescentar esse cabeçalho a uma requisição para cá, então ele reforça o `SameSite`
  (que não diferencia portas: outra aplicação no mesmo IP contaria como o "mesmo site"). O `/login` não exige.
- Cada refresh token vale **uma vez**: o refresh devolve um novo, e o antigo deixa de funcionar (rotação).
- **Janela de tolerância de 10 s** (`financas.app.refreshToleranciaReusoMs`): duas abas que recarregam juntas mandam o
  mesmo cookie. Se um refresh token já usado voltar **até 10 s** depois do primeiro uso, a API devolve outro token
  novo da mesma sessão, em vez de derrubá-la. Isso vale também para duas requisições exatamente simultâneas.
- **Depois da janela**, um refresh token já usado é tratado como cópia e **encerra a sessão**: todos os refresh tokens
  daquele login param de funcionar. As sessões de outros logins (outro aparelho) continuam.
- Token desconhecido, vencido, já usado (fora da janela) ou encerrado: sempre `401` com a mesma mensagem.
- O banco guarda só o hash SHA-256 do refresh token, nunca o valor.

Para sair (`204` sempre, mesmo sem cookie ou com um token que não existe):

```bash
curl -X POST http://localhost:8080/api/auth/logout -b cookies.txt -c cookies.txt -H 'X-Financas: 1'
# 204, com Set-Cookie: refresh_token=; Max-Age=0; ...  (o navegador apaga o cookie)
```

O logout encerra a sessão do refresh token e apaga o cookie. O access token já emitido continua valendo até vencer
(no máximo 15 min), porque a API não consulta o banco para validar o JWT.

> **Proxy sem reescrever o caminho:** o cookie só é enviado para `/api/auth`. Por isso o front tem que chamar a API na
> mesma origem, por um proxy que repassa `/api/...` para o back-end **com o mesmo caminho**: no Angular, sem
> `pathRewrite` no `proxy.conf.json`; no nginx, `proxy_pass http://api:8080;` sem barra nem caminho no final (com
> `http://api:8080/`, o nginx troca o prefixo). Se o back-end recebesse `/auth/refresh`, o navegador não teria mandado
> o cookie para o caminho que o front chamou.

## Endpoints existentes

| Método | Caminho | Acesso |
|---|---|---|
| `POST` | `/api/auth/register` | público |
| `POST` | `/api/auth/login` | público |
| `POST` | `/api/auth/refresh` | público (cookie `refresh_token` + cabeçalho `X-Financas`) |
| `POST` | `/api/auth/logout` | público (cookie `refresh_token` + cabeçalho `X-Financas`) |
| `GET`, `POST` | `/api/categorias` | token (`?incluirArquivadas=true` lista também as arquivadas) |
| `GET`, `PUT`, `DELETE` | `/api/categorias/{id}` | token |
| `PATCH` | `/api/categorias/{id}/arquivar` e `/desarquivar` | token |
| `GET`, `POST` | `/api/contas` | token |
| `GET`, `PUT`, `DELETE` | `/api/contas/{id}` | token |
| `GET`, `POST` | `/api/transacoes` | token (receita, despesa ou transferência; `GET` aceita os filtros `mes`, `de`, `ate`, `categoriaId` e `contaId`) |
| `GET`, `PUT`, `DELETE` | `/api/transacoes/{id}` | token |
| `GET` | `/api/resumo` | token (`?mes=AAAA-MM`, padrão: o mês atual; `?contaId=` para uma conta só) |
| `GET` | `/swagger-ui.html`, `/v3/api-docs` | público, **só no desenvolvimento** ([Swagger](#documentação-da-api-swagger)) |

Categorias, contas e transações pertencem ao usuário do token: cada um só lista, lê, altera e apaga os próprios
dados. O ID de outro usuário responde `404`, igual a um ID que não existe. A categoria e a conta de uma transação
também têm que ser do mesmo usuário (senão, `404`).

### Respostas de erro

Todo erro responde no mesmo formato JSON, para o front tratar tudo de um jeito só:

```json
{"timestamp":"2026-12-08T13:00:00Z","status":400,"error":"Bad Request","message":"Dados inválidos","path":"/api/transacoes",
 "campos":[{"campo":"tipo","mensagem":"Valor inválido. Aceitos: RECEITA, DESPESA."}]}
```

| Status | Quando | `message` |
|---|---|---|
| `400` | campo inválido no corpo (`@Valid`), valor que não cabe no tipo do campo (enum, data, número) | `Dados inválidos`, com a lista `campos` |
| `400` | JSON malformado ou corpo ausente | `Corpo da requisição ausente ou com JSON inválido.` |
| `400` | parâmetro da URL com formato errado (`?mes=2026-13`) ou obrigatório ausente | cita o parâmetro e o formato esperado |
| `401` | sem token, token inválido/expirado, login errado; refresh sem cookie ou com refresh token inválido | — |
| `403` | `/api/auth/refresh` ou `/logout` sem o cabeçalho `X-Financas` | `Cabeçalho X-Financas obrigatório nesta rota.` |
| `404` | ID inexistente ou de outro usuário; rota inexistente | — |
| `405` / `415` | método HTTP errado para o caminho / `Content-Type` que não é JSON | — |
| `406` | o cliente não aceita JSON (ex.: `Accept: application/xml`) | sem corpo: nem o JSON de erro pode ser enviado |
| `400` | combinação inválida numa transferência (sem destino, destino igual à origem, com categoria) ou destino numa receita/despesa | diz o que corrigir |
| `409` | regra de negócio (ex.: excluir categoria com transações) ou restrição do banco numa corrida entre duas requisições | a restrição do banco **não** é citada |
| `500` | erro inesperado | `Erro interno. Tente novamente mais tarde.` (o detalhe fica só no log) |

Mensagens de bibliotecas (Jackson, banco, Spring) nunca vão para o corpo, porque citam classes, tabelas e restrições
internas. Valores em dinheiro (`valor`, `saldoInicial`) aceitam no máximo 13 dígitos inteiros e 2 decimais, como a
coluna do banco: `1.239` responde `400` (antes, era gravado arredondado).

> **Limite conhecido:** o único `403` hoje é o do cabeçalho `X-Financas`, que sai do controller e passa pelo tratamento
> de erros (nosso formato). O Spring Security não devolve `403` (só existem rotas públicas e rotas para usuário logado,
> sem papéis). Quando houver rotas por papel (ex.: ADMIN), o `SecurityConfig` vai precisar de um `AccessDeniedHandler`
> com este mesmo formato. Um erro dentro de um filtro (antes do controller) também sai no formato padrão do Spring Boot.

### Contas

Toda transação acontece numa conta (`contaId` é obrigatório). Uma conta tem `nome`, `tipo` (`CORRENTE`, `CARTEIRA`,
`POUPANCA`, `INVESTIMENTO` ou `CARTAO_CREDITO`), `saldoInicial` (pode ser negativo) e `dataSaldoInicial`, a data em que
esse saldo valia. No cadastro, o usuário ganha a "Carteira", com saldo zero a partir do dia do cadastro. Uma conta com
transações, inclusive como destino de uma transferência, não pode ser excluída (`409`).

```bash
curl -X POST http://localhost:8080/api/contas -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"nome":"Nubank","tipo":"CORRENTE","saldoInicial":1500.00,"dataSaldoInicial":"2026-11-01"}'
# 201 → {"id":2,"nome":"Nubank","tipo":"CORRENTE","saldoInicial":1500.00,"dataSaldoInicial":"2026-11-01",
#        "saldoAtual":1500.00,"transacoesForaDoSaldo":0}
```

#### Saldo da conta

A conta volta com dois campos calculados (não existe coluna de saldo no banco, então o saldo nunca fica diferente
das transações):

- `saldoAtual` = `saldoInicial` + receitas − despesas − transferências saindo + transferências chegando, com data
  **entre a `dataSaldoInicial` e hoje**, as duas datas incluídas. "Hoje" é o dia em Brasília (`America/Sao_Paulo`),
  mesmo que o servidor rode em UTC.
- `transacoesForaDoSaldo` = quantas transações da conta (inclusive transferências em que ela é a origem ou o destino)
  têm data **anterior** à `dataSaldoInicial`.

Na prática:

| Data da transação | Entra no `saldoAtual`? | `foraDoSaldo` da transação |
|---|---|---|
| Antes da `dataSaldoInicial` | não (o saldo inicial já inclui o que aconteceu antes) | `true`, e conta em `transacoesForaDoSaldo` |
| Na `dataSaldoInicial` até hoje | sim | `false` |
| Depois de hoje (futura) | ainda não; entra sozinha quando o dia chegar | `false` |

A transação anterior é aceita normalmente (`201`); o `foraDoSaldo: true` é um aviso para o usuário corrigir a data
dela ou recuar a `dataSaldoInicial` da conta (o saldo se recalcula na hora).

#### A conta dentro da transação

A transação traz a conta **resumida**: só `id`, `nome` e `tipo`, sem `saldoInicial`, `dataSaldoInicial` nem saldo.
Assim, listar transações não calcula o saldo de cada uma. Para ver o saldo, use `/api/contas`.

```bash
curl http://localhost:8080/api/transacoes/5 -H "Authorization: Bearer $TOKEN"
# 200 → {"id":5,"descricao":"Mercado","valor":80.00,"data":"2026-11-28","tipo":"DESPESA",
#        "categoria":{...}, "conta":{"id":2,"nome":"Nubank","tipo":"CORRENTE"}, "contaDestino":null,
#        "foraDoSaldo":false}
```

> **Mudança no JSON (item 11):** até a V6, `conta` dentro da transação tinha também `saldoInicial` e
> `dataSaldoInicial`. Agora tem só `id`, `nome` e `tipo`, e a transação ganhou o campo `foraDoSaldo`.
>
> **Mudança no JSON (item 21):** a transação ganhou `contaDestino` (resumida como `conta`; `null` na receita e na
> despesa), e `categoria` passou a poder vir `null` (na transferência). O `tipo` aceita também `TRANSFERENCIA`.

### Filtrar as transações

`GET /api/transacoes` aceita filtros opcionais na URL, que podem ser combinados (cada um a mais restringe a lista):

| Parâmetro | Exemplo | O que traz |
|---|---|---|
| `mes` | `?mes=2026-12` | o mês inteiro, do dia 1 ao último dia (o back calcula se são 28, 29, 30 ou 31 dias) |
| `de` / `ate` | `?de=2026-12-01&ate=2026-12-15` | o intervalo, com **as duas pontas incluídas**; pode vir só um dos dois |
| `categoriaId` | `?categoriaId=3` | só as transações dessa categoria (inclusive arquivada ou "Sem categoria") |
| `contaId` | `?contaId=2` | só as transações dessa conta, inclusive as transferências que saem dela **ou chegam nela** |

- **Sem filtro**, a listagem traz todas as transações do usuário (como antes do item 12).
- `categoriaId` nunca traz transferências: elas não têm categoria.
- **Ordem:** mais recentes primeiro; no mesmo dia, a lançada por último primeiro (maior `id`).
- `mes` junto com `de`/`ate`, `de` depois de `ate`, ou um valor fora do formato (`mes=2026-13`, `de=ontem`,
  `categoriaId=abc`) → `400` no formato JSON padrão de erro, com o nome do parâmetro na mensagem.
- `categoriaId` ou `contaId` de outro usuário ou inexistente → `404`, com a mesma mensagem nos dois casos.

```bash
curl "http://localhost:8080/api/transacoes?mes=2026-12&contaId=2" -H "Authorization: Bearer $TOKEN"
# 200 → [{"id":9,"data":"2026-12-20",...}, {"id":7,"data":"2026-12-03",...}]

curl "http://localhost:8080/api/transacoes?mes=2026-13" -H "Authorization: Bearer $TOKEN"
# 400 → {..., "message":"Valor inválido para o parâmetro 'mes' (use o formato AAAA-MM, ex.: 2026-12).", ...}
```

### Resumo do mês

`GET /api/resumo?mes=2026-06` devolve os números do mês para o Início (o dashboard do front):

```bash
curl "http://localhost:8080/api/resumo?mes=2026-06" -H "Authorization: Bearer $TOKEN"
# 200 → {"mes":"2026-06","contaId":null,
#        "totalReceitas":5000.00,"totalDespesas":1830.50,"resultado":3169.50,
#        "despesasPorCategoria":[{"categoria":{"id":3,"nome":"Moradia"},"total":1200.00,"percentual":65.6},
#                                {"categoria":{"id":1,"nome":"Alimentação"},"total":630.50,"percentual":34.4}],
#        "saldoAtual":12450.00}
```

- **`mes`** é opcional: sem ele, vale o mês atual (fuso de Brasília). A resposta diz qual mês foi usado.
- **`contaId`** (opcional) faz a resposta **inteira** ser de uma conta só: totais, categorias e saldo.
  Conta de outro usuário ou inexistente → `404`.
- **Totais:** somam **todas** as receitas e despesas com data no mês, ou seja, exatamente as que
  `GET /api/transacoes?mes=` lista, menos as transferências. Isso inclui as **futuras** do mês (o aluguel lançado para o dia 20 já conta no mês) e as **fora do saldo**
  (anteriores à data do saldo inicial da conta: a despesa aconteceu naquele mês, só não mexe no saldo).
- **`resultado`** = receitas − despesas; fica negativo quando o mês fecha no vermelho.
- **`despesasPorCategoria`:** só as categorias com despesa no mês (inclusive arquivada e "Sem categoria"), da
  maior para a menor; no empate, pelo nome em ordem alfabética do português ("Água" antes de "Alimentação").
  Receitas não entram nessa lista.
- **`percentual`** (em cada item de `despesasPorCategoria`): a parte da categoria no `totalDespesas`, em %, com 1
  casa e arredondamento para cima no meio (`6,25` → `6.3`). É calculado na API para o front não fazer conta com
  dinheiro. Por causa do arredondamento, a soma pode dar `99.9` ou `100.1`, e uma categoria muito pequena pode vir
  com `0.0` (ela continua na lista, com o valor).
- **`saldoAtual` é o saldo de HOJE, não o do fim do mês escolhido.** Olhando março, o saldo mostrado continua
  sendo o de agora: é a soma do `saldoAtual` de todas as contas (o mesmo de `GET /api/contas`), ou só o da
  conta do `contaId`. As transações futuras contam nos totais do mês, mas não nesse saldo.
- **Transferências não entram** em `totalReceitas`, `totalDespesas`, `resultado` nem em `despesasPorCategoria`
  (o dinheiro só mudou de conta). Elas aparecem só no `saldoAtual` de cada conta.
- Valores em dinheiro sempre com 2 casas (`0.00`, não `0`).

### Transferências e cartão de crédito

Uma transferência é **uma** transação com `tipo` `TRANSFERENCIA`: `contaId` é a conta de onde o dinheiro sai e
`contaDestinoId` é a conta para onde ele vai. Ela não tem categoria.

```bash
curl -X POST http://localhost:8080/api/transacoes -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"descricao":"Para a poupança","valor":200.00,"data":"2026-06-10","tipo":"TRANSFERENCIA","contaId":2,"contaDestinoId":3}'
# 201 → {"id":8,"descricao":"Para a poupança","valor":200.00,"data":"2026-06-10","tipo":"TRANSFERENCIA",
#        "categoria":null,"conta":{"id":2,"nome":"Nubank","tipo":"CORRENTE"},
#        "contaDestino":{"id":3,"nome":"Poupança","tipo":"POUPANCA"},"foraDoSaldo":false}
```

- **Regras (`400`):** na transferência, `contaDestinoId` é obrigatória, diferente de `contaId`, e `categoriaId` não pode
  vir; na receita e na despesa, `contaDestinoId` não pode vir. As duas contas têm que ser do usuário (senão, `404`).
  O `PUT` segue as mesmas regras e pode trocar o tipo (uma despesa lançada por engano vira transferência, e vice-versa).
- **Saldo:** a origem perde o valor e o destino ganha; o saldo consolidado (soma das contas) não muda.
- **`foraDoSaldo`:** cada conta tem a sua `dataSaldoInicial`. A transferência é marcada se a data dela for anterior à
  de **pelo menos uma** das duas contas; ela fica fora do saldo dessa conta e entra no da outra.
- **Resumo e filtros:** fora dos totais e das categorias do resumo; `?contaId=` traz a transferência nas duas contas.
- O banco garante as mesmas regras com `CHECK`s (nem um SQL direto grava uma transferência pela metade), e a chave
  estrangeira do destino é `ON DELETE RESTRICT`.

**Cartão de crédito** é uma conta de tipo `CARTAO_CREDITO`, e o saldo negativo é o que se deve:

| Acontecimento | Como lançar | Efeito |
|---|---|---|
| Fatura em aberto ao cadastrar o cartão | `saldoInicial` negativo (ex.: `-1500.00`) | o saldo começa devendo |
| Compra | despesa no cartão, com a categoria da compra | a dívida cresce; entra no resumo no mês da compra |
| Estorno | receita no cartão | a dívida diminui |
| Pagamento da fatura | transferência da conta corrente para o cartão | a corrente cai, o cartão volta a zero; **não** entra no resumo |

Assim cada compra conta uma vez só nas despesas do mês: antes, lançar também o pagamento como despesa contava o
mesmo gasto duas vezes.

> **Limitações (por enquanto):** sem fechamento nem vencimento (a "fatura" é o saldo atual do cartão), sem limite e
> sem parcelamento (uma compra parcelada é lançada pelo total na data da compra, ou uma despesa por mês, à mão).
> Também ainda não existe filtro por `tipo` na listagem nem os totais de transferências no resumo.

### Arquivar categoria e "Sem categoria"

- **Arquivar** (`PATCH /api/categorias/{id}/arquivar`, 200) tira a categoria da listagem padrão e impede que ela seja
  usada em transações novas (`409`). As transações antigas continuam com ela e podem ser editadas sem trocar de
  categoria. `PATCH .../desarquivar` desfaz. Arquivar duas vezes não é erro.
- **Excluir** continua só para categoria sem transações. Com transações, responde `409` sugerindo arquivar.
- **"Sem categoria":** todo usuário tem uma (campo `semCategoria: true`). Uma transação criada ou editada sem
  `categoriaId` vai para ela. Ela não pode ser arquivada, renomeada nem excluída (`409`).

```bash
curl -X PATCH http://localhost:8080/api/categorias/1/arquivar -H "Authorization: Bearer $TOKEN"
# 200 → {"id":1,"nome":"Alimentação","arquivada":true,"semCategoria":false}

curl -X POST http://localhost:8080/api/transacoes -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"descricao":"Pix","valor":20.00,"data":"2026-11-28","tipo":"DESPESA","contaId":1}'
# 201 → {..., "categoria":{"id":9,"nome":"Sem categoria",...}, "conta":{"id":1,"nome":"Carteira",...}}
```

## Testes

Os testes de integração usam **Testcontainers**: cada execução sobe um PostgreSQL 16 descartável no Docker,
roda as migrations do Flyway nele e o remove no final. Basta o **Docker rodando**. Não é preciso subir o banco
do `docker compose` nem preencher o `.env`, porque os testes usam um segredo JWT próprio.

Em `backend-financas/`:

```bash
./mvnw verify                                  # build + todos os testes
./mvnw test -Dtest=CategoriaIntegracaoTest     # uma classe
./mvnw test -Dtest=AuthIntegracaoTest#loginComSenhaErradaResponde401   # um teste
```

Na primeira execução o Docker baixa a imagem `postgres:16`, então demora um pouco mais.

O que é coberto (`src/test/java/.../controller/`):

- `AuthIntegracaoTest`: cadastro (201, 409 username/email repetido, 400 com a lista `campos`), login (200 com token,
  401 senha errada ou usuário inexistente) e acesso a rota protegida sem token, com token inválido e com token válido.
- `LimiteDaSenhaIntegracaoTest`: o máximo da senha é de 72 bytes, não de 72 caracteres (72 "a", 36 "ç" e 18 emojis
  entram e o login funciona; 73 "a", 37 "ç", 19 emojis → 400 no campo `password`, nada gravado); o mínimo continua em
  caracteres.
- `ferramentas/GerarHashDeSenhaTest`: a ferramenta do `redefinir-senha.sh` gera um hash que o login da API aceita
  (mesmo prefixo `$2a$10$` do codificador da API), lê a senha só da entrada padrão (argumento é recusado), tira só a
  quebra de linha do fim e recusa o que o cadastro recusa sem repetir a senha na mensagem.
- `RefreshTokenIntegracaoTest`: refresh token no cookie (atributos `HttpOnly`, `Secure`, `SameSite=Strict`,
  `Path=/api/auth`, `Max-Age`; fora do JSON), só o hash no banco, validade de 15 min e de 7 dias, rotação, refresh sem
  cookie, vencido ou desconhecido (401), `403` sem o cabeçalho `X-Financas` (sem gastar o token), janela de tolerância
  (reuso em 5 s e em exatamente 10 s aceitos, reuso depois de 10 s encerra a sessão sem afetar outra, sessão encerrada
  não volta), logout (apaga o cookie; idempotente), o refresh da Ana gerando um token da Ana, e dois refreshes
  simultâneos com o mesmo token (os dois funcionam; o reuso depois da janela derruba a sessão inteira).
  O `config/RefreshTokenCookieTest` (unidade, sem Spring) confere o cookie sem `Secure` quando `COOKIE_SEGURO=false`.
- `FiltroJwtIntegracaoTest`: token expirado, token assinado com outra chave, token válido de um usuário que não existe
  mais e header `Authorization` sem o prefixo `Bearer` (token puro ou `Basic`): todos respondem 401 com o corpo JSON padrão.
- `CategoriaIntegracaoTest` e `TransacaoIntegracaoTest`: CRUD completo, 404 para ID inexistente, 400 de validação,
  409 ao excluir categoria com transações (e a transação continua existindo) e 404 ao criar transação com categoria inexistente.
  A listagem de transações busca a categoria e a conta na mesma consulta: o número de consultas não cresce com a lista.
  O `valor` da transação fora do limite (`1.239` ou 15 dígitos) responde `400` no POST e no PUT sem gravar nada, e o
  maior valor que cabe (`9999999999999.99`) é aceito.
- `FiltroTransacaoIntegracaoTest`: filtros da listagem. Sem filtro traz tudo; `mes` inclui o dia 1 e o último dia e
  nada de fora (31/05 e 01/07 ficam fora de junho), fevereiro termina no dia 28 ou no 29 (ano bissexto); `de`/`ate`
  incluem as duas pontas e funcionam sozinhos; categoria, conta e a combinação dos filtros; categoria arquivada e
  "Sem categoria" filtráveis; ordem por data com desempate pelo `id`; `400` para valor fora do formato, `mes` com
  `de`/`ate` e `de` depois de `ate`; `404` para categoria ou conta inexistente; e o número de consultas não cresce
  com a lista também com filtro.
- `ResumoMensalIntegracaoTest`: resumo do mês. Mês vazio com `0.00` (2 casas no JSON), receitas, despesas e
  resultado (inclusive negativo), limites do mês (com e sem `contaId`), centavos exatos, futuras e fora do saldo
  nos totais mas não no saldo, totais iguais à soma da lista de transações do mês, despesas por categoria (agrupadas,
  da maior para a menor, receita fora da lista, empate pelo nome em português com "Água" e "Alimentação", arquivada
  e "Sem categoria"), percentual de cada categoria (33,3 três vezes, arredondamento 6,25 → 6,3, categoria pequena
  com 0,0, 100,0 com uma só, sobre as despesas da conta com `contaId`), `saldoAtual` igual à soma das contas, `contaId` restringindo a resposta inteira, mês padrão
  pelo relógio (e o fuso: 01h UTC de 01/07 ainda é junho), `400` de mês inválido, `404` de conta inexistente e o
  número de consultas que não cresce com transações e categorias (só com as contas, por causa do saldo).
- `IsolamentoIntegracaoTest`: o usuário B não vê os dados do usuário A na listagem e recebe 404 ao ler, alterar ou
  apagar a categoria, a conta ou a transação de A, ou ao usar a categoria ou a conta de A numa transação. Depois de cada tentativa, o teste
  confere com o token de A que os dados dele continuam iguais. O saldo de cada um conta só as próprias transações.
  Nos filtros, B não vê as transações de A no mesmo mês e recebe o mesmo `404` de um ID inexistente ao filtrar
  pela categoria ou pela conta de A. No resumo do mês, B não vê os totais, as categorias nem o saldo de A, e o
  `contaId` de A responde o mesmo `404` de uma conta inexistente. Transferir para a conta de A ou a partir dela, ou
  mover o destino de uma transferência para a conta de A, também responde `404`, sem gravar nada.
- `ErrosPadronizadosIntegracaoTest`: o formato JSON de todo erro. JSON malformado e corpo ausente (`400`), enum, data,
  texto num campo numérico, objeto num campo de texto e ID maior que o limite (`400` com o campo em `campos`, sem citar classes nem o Jackson),
  rota inexistente (`404`), método errado (`405`), `Content-Type` texto (`415`), `Accept` XML (`406` sem corpo), parâmetro obrigatório ausente (`400`
  em português, numa rota que só existe nos testes), `409` de restrição do banco sem o nome da restrição e `500`
  genérico sem a mensagem da exceção (com o stack trace no log). O `409` e o `500` são provocados por um espião
  (`@MockitoSpyBean`) no `CategoriaService`, o mesmo do `CategoriasPadraoIntegracaoTest`, para reaproveitar o contexto.
- `CategoriasPadraoIntegracaoTest`: o cadastro cria as 8 categorias padrão e a "Sem categoria", uma cópia para cada usuário, que podem ser
  usadas em transações; um cadastro recusado (409) não cria categorias; e, se a criação das categorias falhar
  (simulada com `@MockitoSpyBean`), o usuário também não é gravado (rollback).
- `ArquivarCategoriaIntegracaoTest`: arquivar e desarquivar (inclusive duas vezes e de outro usuário, que dá 404), a
  categoria arquivada fora da listagem padrão e dentro da `?incluirArquivadas=true`, `409` ao usá-la numa transação
  nova ou ao mover uma transação para ela, e a transação antiga que continua com ela e pode ser editada.
- `SemCategoriaIntegracaoTest`: transação sem `categoriaId` vai para a "Sem categoria" do próprio usuário; ela não pode
  ser arquivada, renomeada nem excluída; e o banco recusa uma segunda "Sem categoria" ou arquivá-la direto no SQL.
- `TransferenciaIntegracaoTest`: transferência numa linha só (sai da origem, entra no destino, saldo consolidado
  igual), `400` das regras no `POST` e no `PUT`, `PUT` trocando o destino (três contas) e trocando transferência por
  despesa e de volta (categoria `null` também no banco), exclusão devolvendo os saldos, `409` ao excluir a conta de
  origem ou de destino, a data contra a `dataSaldoInicial` de cada conta (anterior só ao destino, só à origem, às duas,
  futura, no dia do saldo inicial e hoje), resumo sem a transferência nos totais e nas categorias (geral e por conta),
  filtros (`contaId` nas duas contas, `categoriaId` sem transferência), o cartão de crédito completo (saldo inicial
  negativo, compras, estorno, pagamento da fatura e o resumo contando cada compra uma vez), listagem sem N+1 com a
  conta de destino, os `CHECK`s da V9 recusando SQL direto e a chave estrangeira `ON DELETE RESTRICT`.
- `ContaIntegracaoTest`: CRUD de conta, a "Carteira" do cadastro, 400 de validação (inclusive saldo com mais de 2
  casas), 409 ao excluir conta com transações, a conta dentro da transação (resumida; criar, mudar de conta, conta
  inexistente) e o saldo inicial enviado **como texto** (`"-1500.00"`, como o front manda), aceito e ainda validado.
- `SaldoContaIntegracaoTest`: saldo calculado. Conta sem transações (saldo = inicial), receita soma e despesa
  subtrai, transação no dia da `dataSaldoInicial` entra, a do dia anterior não entra e é sinalizada, a de hoje entra,
  a futura não entra e não é sinalizada, saldo negativo, centavos exatos (0,10 + 0,20 = 0,30), transação de outra
  conta não entra, listagem com o saldo de cada conta, e o saldo acompanhando a mudança da `dataSaldoInicial`, a troca
  de conta e a exclusão de uma transação. Também o **fuso**: às 22h de Brasília (01h UTC do dia seguinte) a
  transação do dia seguinte ainda é futura. Os testes usam um relógio parado (`IntegracaoTestBase.HOJE`), não o do
  computador.
- `ActuatorIntegracaoTest`: `/actuator/health` sem token e só com `{"status":"UP"}`; os outros endpoints do actuator
  exigem token e, com token, não existem (só o health está exposto).
- `SwaggerDesligadoIntegracaoTest` e `SwaggerLigadoIntegracaoTest`: desligado (o padrão, como em casa), as rotas do
  Swagger dão `401` sem token e `404` com token, inclusive `/webjars/**`; ligado, a documentação e a página respondem
  sem token, mas o resto da API continua pedindo token; o esquema Bearer vale para toda a API, menos as rotas de
  `/api/auth`; o `mes` aparece como `AAAA-MM` e o dinheiro como número. A classe "ligado" tem um contexto Spring
  próprio (por causa da propriedade).
- `MigracaoV5Test`, `MigracaoV6Test` e `MigracaoV9Test`: aplicam as migrations até a versão anterior num banco
  separado, gravam usuários e dados "antigos" e aí aplicam a migration testada. A V5 dá a "Sem categoria" a cada
  usuário sem arquivar nada; a V6 dá a "Carteira" a cada usuário e move para ela as transações dele, sem apagar
  nenhuma; a V9 mantém as receitas e despesas antigas iguais (passam nos `CHECK`s novos) e passa a aceitar uma conta
  de cartão e uma transferência. A parte comum fica em `MigracaoTestBase`.

A configuração comum (container, propriedades, relógio parado em `HOJE`, limpeza das tabelas antes de cada teste e
atalhos como `registrarELogar`) fica em `IntegracaoTestBase`.

## Cobertura de testes (JaCoCo)

O plugin do JaCoCo está ligado ao `verify`: o `prepare-agent` acompanha quais linhas os testes executam e o
`report` gera o relatório no final. Em `backend-financas/`:

```bash
./mvnw verify
```

Abra `backend-financas/target/site/jacoco/index.html` no navegador. Dá para navegar por pacote e classe até o
código-fonte, com as linhas cobertas em verde, as não cobertas em vermelho e os `if` cobertos pela metade em amarelo.
Na mesma pasta ficam `jacoco.xml` e `jacoco.csv`, para ferramentas. O código gerado pelo Lombok fica fora da conta
(`lombok.config`).

No GitHub Actions o mesmo relatório é publicado como artefato `relatorio-jacoco` em cada execução do workflow
(aba **Actions** → execução → **Artifacts**). Baixe o `.zip`, extraia e abra o `index.html`.

Este README não traz os percentuais de cobertura, porque eles mudam a cada tarefa e ficariam desatualizados. Para
saber os números do momento, gere o relatório localmente ou abra o artefato da última execução do CI.

## Front-end (Angular)

Fica em `frontend-financas/`. Precisa do **Node 24** (a versão está no `.nvmrc`; com o `nvm`, basta `nvm use`
dentro da pasta) e da **API rodando** em `http://localhost:8080` (seções 2 e 3).

```bash
cd frontend-financas
nvm use          # Node 24, do .nvmrc (a primeira vez: nvm install)
npm ci           # instala as dependências exatamente como no package-lock.json
npm start        # ng serve em http://localhost:4200
```

Abra `http://localhost:4200`, crie uma conta e entre.

### Proxy de desenvolvimento

O `ng serve` repassa toda chamada a `/api/...` para a API (`proxy.conf.json`). O navegador só fala com
`localhost:4200`: front e API ficam na **mesma origem**, sem CORS. O proxy **não reescreve o caminho**
(`/api/auth/refresh` chega à API como `/api/auth/refresh`): o cookie do refresh token tem `Path=/api/auth`, e o
navegador só o manda para esse caminho. O nginx de casa segue a mesma regra.

**Celular na rede de casa:** `npm start -- --host 0.0.0.0` e, no celular, `http://<ip-do-computador>:4200`. Em
`http://localhost` o navegador aceita o cookie `Secure`, mas pelo IP não (não é HTTPS): para testar pelo celular,
ponha `COOKIE_SEGURO=false` no `.env` da API até o HTTPS de casa (ver seção 1).

### Sessão no navegador

| Situação | O que o front faz |
|---|---|
| Login | Guarda o access token **só em memória** (nada no `localStorage`/`sessionStorage`). O refresh token fica no cookie `HttpOnly`, que o JavaScript não lê. |
| Abrir ou recarregar a página (F5) | Antes da primeira tela, chama `POST /api/auth/refresh` (com `X-Financas`). Com o cookie válido, abre direto a tela pedida; sem ele, vai para o login, que depois volta à tela pedida (`?voltar=`). |
| API responde 401 (access token de 15 min venceu) | Renova o token **uma vez só**, mesmo com várias requisições falhando juntas (as outras esperam a mesma renovação), e repete cada requisição com o token novo. |
| A renovação dá 401 (sessão vencida ou revogada) | Limpa a sessão e vai para o login com "Sua sessão expirou", guardando a tela atual. |
| A renovação falha por falta de conexão | Mantém a sessão (o cookie pode estar válido) e mostra o aviso de conexão. |
| Sair | Chama `POST /api/auth/logout`, limpa o token (mesmo se a chamada falhar) e avisa as outras abas abertas, que também voltam ao login. |
| Várias abas | Cada aba tem o seu access token; o cookie é um só. Duas abas abrindo juntas ou dois F5 rápidos caem na janela de tolerância de 10 s da API. |

Cadastro não entra direto: depois de cadastrar, o app vai para o login com "Cadastro feito".

### Erros da API

Um interceptor só (`core/erros/erros.interceptor.ts`) transforma qualquer erro de chamada à API num `ErroApi`
(`status`, `mensagem`, `campos`). Sem conexão, API fora do ar (502/503/504) e erro 5xx viram um aviso na parte de
baixo da tela, com uma mensagem nossa (nunca o texto do servidor). Os outros erros vão para a tela: a função
`aplicarErros` põe cada item de `campos` (400) embaixo do campo de mesmo nome no formulário, e a mensagem sem campo
(409, 401 do login) aparece no topo.

### Contas e categorias

| Tela | O que tem |
|---|---|
| **Contas** (`/contas`) | Cartões em ordem alfabética (uma coluna no celular). Cada um mostra o tipo, o **saldo atual** calculado pela API (em vermelho se negativo; no cartão de crédito, com a legenda "fatura em aberto"), o saldo inicial com a data e, quando a API conta transações anteriores à data do saldo inicial, o aviso "N transações antes de … não entram no saldo". Não há total geral: o front não soma dinheiro (o saldo consolidado vem do resumo, no dashboard). |
| **Nova conta / Editar conta** (`/contas/nova`, `/contas/:id/editar`) | Nome, tipo (os 5, inclusive cartão de crédito), saldo inicial e a data dele (começa com hoje, pelo fuso do aparelho). O valor é digitado **sempre sem sinal**: os teclados numéricos de celular nem sempre têm o "-". Ao lado, o seletor **Tenho / Devo** diz se ele é negativo. No cartão de crédito, o campo vira "Fatura em aberto" e o padrão é "Devo". |
| **Categorias** (`/categorias`) | Lista em ordem alfabética, com a "Sem categoria" por último e sem ações. Cada uma tem o menu ⋮: Renomear (num diálogo), Arquivar/Desarquivar e Excluir. "Mostrar arquivadas" traz também as arquivadas, marcadas. |

Excluir pede confirmação. Os conflitos da API viram explicações:

- **Conta com transações (409):** contas não são arquivadas; o diálogo explica que é preciso apagar as transações
  dela ou movê-las para outra conta.
- **Categoria com transações (409):** o diálogo oferece o botão **Arquivar**, que arquiva na hora (ela continua nas
  transações antigas e some das escolhas de transações novas).
- **404** (apagada em outra aba): a lista se atualiza; no formulário da conta, aparece "Esta conta não existe mais".

No aviso de transações fora do saldo, o link **Ver as transações** abre a lista de transações da conta até o dia
anterior ao saldo inicial (`/transacoes?contaId=…&ate=…`): são exatamente as que o aviso contou.

### Início (dashboard)

A tela depois do login (`/?mes=AAAA-MM&contaId=`) mostra o resumo do mês, tudo vindo do `/api/resumo`:

- **Saldo hoje** (de todas as contas, ou da conta escolhida). Olhando outro mês, a legenda lembra que é o saldo de
  hoje, não o do fim daquele mês. Cartão de crédito com saldo negativo: "fatura em aberto".
- **Receitas, Despesas e Resultado** do mês, como na lista de transações. Com filtro de conta, a legenda lembra que
  transferências não entram nos totais.
- **Despesas por categoria** em barras horizontais, na ordem da API (a maior primeiro): nome, valor e percentual de
  cada uma. Tocar numa categoria abre as transações dela no mês (e na conta, se houver filtro).
- ‹ › e "Mês atual" para trocar de mês (o mesmo componente da lista de transações, `compartilhado/navegacao-de-mes.ts`),
  seletor de conta, "Lançar transação" (o "+" no celular) e "Ver as transações do mês".

**Gráfico sem biblioteca:** as barras são HTML e CSS, dentro da tela, que é carregada só quando é aberta (o pacote
inicial não mudou). A largura da barra é o `percentual` da API, direto (`[style.width.%]`): a barra cheia é 100% das
despesas do mês. Uma categoria que arredondou para `0,0%` ganha uma largura mínima de 4 px, para não sumir. O
percentual aparece como texto, convertido sem conta (`36.5` → `"36,5%"`, em `compartilhado/percentual.ts`). As barras
são só desenho (`aria-hidden`): o texto de cada item ("Alimentação R$ 450,00 36,5% das despesas") é o que o leitor de
tela lê.

**Estados vazios:**

- **Sem nenhuma conta** (a Carteira do cadastro pode ter sido excluída): "Crie sua primeira conta", com o link para
  Contas, e nada mais.
- **Mês sem nenhuma receita nem despesa** (o primeiro dia de uso, ou um mês só com transferências): "Nenhuma receita
  ou despesa em janeiro de 2027", com "Lançar transação", no lugar dos totais e do gráfico. O saldo continua (pode
  haver saldo inicial). O estado é do mês (e da conta escolhida): a API do resumo não diz se existe alguma transação
  em outro mês.
- **Mês com receita, mas sem despesa:** os totais aparecem, e o gráfico diz "Nenhuma despesa em …".
- Conta do filtro que não existe mais → "Esta conta não existe mais" e "Ver todas as contas"; erro do servidor →
  "Tentar de novo". Se a lista de contas falhar, o resumo aparece assim mesmo (o seletor fica só com "Todas").

**Lançar a partir do Início:** "Lançar transação" abre o formulário com `?origem=inicio&mes=…&contaId=…`. Com esse
parâmetro, Cancelar, salvar e excluir voltam para o Início (depois de salvar, no mês da transação salva). Só o valor
`inicio` é aceito: qualquer outro (ou nenhum) volta para Transações, como antes.

### Transações

| Tela | O que tem |
|---|---|
| **Transações** (`/transacoes?mes=AAAA-MM&contaId=&categoriaId=`) | O mês atual por padrão, com ‹ › para trocar de mês e "Mês atual" para voltar. Filtros de conta e de categoria (as arquivadas aparecem marcadas: meses antigos usam categorias que hoje estão arquivadas). No topo, **Receitas, Despesas e Resultado do mês, vindos do `/api/resumo`** (o front não soma). As transações vêm agrupadas por dia ("Hoje", "Ontem", "seg., 8 de jun."), na ordem da API. Receita aparece com "+" e despesa com "−"; transferência sem sinal ("⇄ Banco → Nubank") e, filtrando uma conta, com "−" se sai dela e "+" se entra (o pagamento da fatura aparece como "+" no cartão). Transação fora do saldo tem o aviso "⚠ fora do saldo" na linha. Tocar na linha abre a edição. |
| **Nova transação / Editar transação** (`/transacoes/nova`, `/transacoes/:id/editar`) | Tipo (Despesa, Receita, Transferência), valor, descrição, categoria (ou "Sem categoria"), conta e data. Na transferência, a categoria some e aparecem "De" e "Para" ("Para" não oferece a conta de "De"). Editar tem o botão Excluir, com confirmação. |

O mês e os filtros ficam na URL: F5, o voltar do navegador e um link copiado abrem a mesma lista. O formulário
recebe esses parâmetros e volta para eles (depois de salvar, no mês da transação salva, para ela aparecer).

**Lançar um gasto no celular:** o botão redondo "+" no canto da lista (ou "Lançar transação" na tela inicial) abre
o formulário já como Despesa, com o foco no valor (no Android o teclado numérico abre sozinho; no iPhone, o Safari
pede um toque no campo), a data de hoje e a **conta do último lançamento**. Essa conta fica no `localStorage` do
aparelho (`financas.contaPadrao`, **só o id da conta**: é uma preferência, não um dado sensível; o token nunca vai
para o storage). Por ser do aparelho, cada pessoa da casa tem a sua, mesmo com o login compartilhado. Ordem de
escolha: a conta do filtro da lista, depois a lembrada (se ainda existir), depois a primeira em ordem alfabética.
Transferências não mudam a conta lembrada.

Outras regras:

- **Totais com filtro:** com filtro de conta, os totais são da conta, e a legenda lembra que transferências não
  entram neles. O `/api/resumo` não filtra por categoria: com filtro de categoria, os totais continuam os do mês, com
  a legenda "Totais do mês, todas as categorias".
- **Categorias arquivadas** não aparecem para escolher numa transação nova. Ao editar uma transação antiga, a
  categoria arquivada dela aparece marcada ("Academia (arquivada)") e o PUT a mantém (a API aceita manter).
- **Aviso de fora do saldo antes de salvar:** se a data for anterior ao saldo inicial da conta (na transferência, de
  qualquer das duas), aparece um aviso embaixo da data. Não impede salvar. É o caso comum da Carteira criada no
  cadastro, que começa no dia do cadastro: o gasto de ontem não entraria no saldo dela.
- **Modo período** (`/transacoes?contaId=…&ate=…`): aberto pelo link do aviso da tela de contas; mostra tudo até a
  data, sem navegação de mês e sem totais (o resumo é por mês).
- **Erros:** 400 com campos vai para embaixo de cada campo; 404 ao abrir → "Esta transação não existe mais"; 404 ou
  409 ao salvar (conta ou categoria excluída ou arquivada em outra aba) → mensagem da API no topo, e as escolhas se
  atualizam; 404 ao excluir → "já tinha sido excluída", de volta à lista; filtro com conta ou categoria que não
  existe → "Limpar filtros".

### Formulários: toque duplo e alterações não salvas

- **Toque duplo:** em todos os formulários (transação, conta, categoria), Salvar e Excluir ficam desabilitados
  enquanto a requisição está pendente, e o próprio método ignora um segundo envio (o segundo toque pode chegar antes
  de a tela se atualizar). Nas listas, Excluir (conta) e o menu ⋮ (categoria) ficam desabilitados durante a ação.
- **Alterações não salvas:** ao sair de um formulário de transação ou de conta com algo digitado (link, menu, voltar
  do navegador), o diálogo pergunta "Descartar as alterações?". Não pergunta depois de salvar ou excluir, nem quando
  a sessão acabou (a ida ao login não fica presa no diálogo). Ao fechar a aba ou recarregar, o navegador mostra o
  aviso dele.

### Celular

- A lista de transações, o Início e o botão "+" respeitam a área segura do iPhone (`env(safe-area-inset-bottom)`, com
  `viewport-fit=cover` no `index.html`): o botão não fica embaixo da barra de gestos, e a lista tem espaço no fim
  para o botão não cobrir o último valor.
- A altura da moldura usa `100dvh` (a altura visível, que acompanha a barra de endereço que aparece e some), não
  `vh`.
- Mês e cabeçalhos de dia ficam parados no topo ao rolar; os filtros ficam lado a lado e quebram linha em telas
  estreitas.

### Formatação e dinheiro

- Tudo em pt-BR: `{{ valor | currency }}` mostra `R$ 1.234,56` e `{{ data | date }}` mostra `15/06/2026`.
  Datas `AAAA-MM-DD` da API passam pelo `DatePipe`, nunca por `new Date('2026-06-15')`, que lê meia-noite em UTC e
  em Brasília mostraria o dia 14.
- O front **não faz contas com dinheiro**: saldos e totais vêm prontos da API e só são formatados.
- **Campo de dinheiro** (`compartilhado/dinheiro.directive.ts`, `<input matInput appDinheiro>`): o usuário digita
  em pt-BR (`1.234,56`, com teclado numérico no celular); o formulário recebe o texto no formato da API (`"1234.56"`)
  e ele vai **como texto** no JSON, sem passar por número de ponto flutuante (a conversão em `compartilhado/dinheiro.ts`
  só mexe com texto). Aceita colar `R$ 1.234,56`. Recusa, com mensagem embaixo do campo: sinal de menos (o seletor
  "Tenho / Devo" faz esse papel), mais de 2 casas, ponto nos centavos (`1.5` seria ambíguo) e mais de 13 dígitos
  antes da vírgula. O sinal do "Devo" é posto por texto (`"-" + valor`), e zero nunca vira `-0.00`. O valor das
  transações usa o mesmo campo, sem o "Tenho / Devo" (é sempre positivo: o tipo diz se entra ou sai).
- "Hoje" no formulário é montado com o ano, o mês e o dia locais, nunca com `toISOString()` (que é UTC: às 22h em
  Brasília já daria o dia seguinte).

### Testes do front

```bash
npm test           # modo observação: roda de novo a cada mudança
npm run test:ci    # uma vez, com cobertura em coverage/ (abra coverage/frontend-financas/index.html)
```

Os testes usam **Vitest** com `jsdom` (sem abrir navegador) e a API simulada (`HttpTestingController`), no fuso de
Brasília (`TZ=America/Sao_Paulo` nos scripts do `package.json`). Cobrem:

- `autenticacao.service.spec.ts`: refresh ao abrir a página (200, 401, sem conexão; um só mesmo chamado duas vezes),
  token só em memória, renovação compartilhada, nova renovação depois de uma terminada, refresh que falha (401 e sem
  conexão), logout (com 204, 500 e sem conexão) e o aviso entre abas.
- `autenticacao.interceptor.spec.ts`: cabeçalho `Authorization`, 401 → renova e repete, 3 requisições simultâneas
  com um só refresh, 401 atrasado, repetição com 401 sem laço, 401 do `/login` e do próprio `/refresh` sem renovação.
- `guards.spec.ts`: o F5 numa rota protegida com cookie válido vai direto a ela (com a configuração real do app),
  login guardando a rota pedida, `?voltar=` só com caminhos do app.
- `dinheiro.spec.ts` e `dinheiro.directive.spec.ts`: conversões válidas e inválidas (milhar, centavos, `R$` colado,
  sinal de menos, `-0,00`, 3 casas, 14 dígitos), "Tenho / Devo" sem `-0.00`, e o campo no formulário.
- `datas.spec.ts` e `meses.spec.ts`: "hoje" e o mês atual às 22h em Brasília, dia anterior (virada de mês e ano
  bissexto), mês anterior e seguinte (virada do ano).
- `conta-padrao.spec.ts` (só o id no `localStorage`, storage bloqueado) e `alteracoes-nao-salvas.guard.spec.ts`.
- `senha.spec.ts` e `cadastro.spec.ts`: o máximo da senha em bytes, como na API (36 "ç" vai para a API; 37 avisa
  antes de enviar).
- `inicio.spec.ts` (dashboard): mês atual e `?mes=` inválido, valores exatamente como a API manda (com um resultado
  "impossível", que a tela não recalcula), saldo negativo, aviso de "saldo de hoje" fora do mês atual, troca de mês
  mantendo a conta, resposta antiga descartada, filtro de conta (URL, resumo, "fatura em aberto"), categorias na
  ordem da API, largura = percentual da API, largura mínima com `0,0%`, barras `aria-hidden` e o texto de cada item,
  links das categorias, primeiro uso sem conta, mês sem lançamentos, conta inexistente, erro do servidor e falha das
  contas. `percentual.spec.ts`: o texto do percentual (`100` → `"100,0%"`, `0` → `"0,0%"`).
- `lista-de-transacoes.spec.ts`: mês padrão no fuso local, navegação, filtros na URL, na lista e no resumo, totais
  vindos do resumo, legendas, agrupamento por dia, sinais (inclusive da transferência com filtro de conta), fora do
  saldo, modo período, resposta antiga descartada ao trocar de mês, erros.
- `formulario-de-transacao.spec.ts`: lançamento rápido (tipo, data, foco, conta lembrada), corpo enviado por tipo,
  "Sem categoria", arquivadas, transferência, aviso de fora do saldo, editar, excluir, toque duplo, alterações não
  salvas, os 400, 404 e 409 da API e a volta para o Início com `?origem=inicio` (qualquer outro valor é ignorado).
- As telas de contas (`lista-de-contas`, `formulario-de-conta`) e de categorias (`lista-de-categorias`), com os 400,
  404 e 409 da API, os diálogos, o menu, o toque duplo e o link "Ver as transações".
- `erros.spec.ts`, `locale.spec.ts` e as telas do item 13 (`login`, `cadastro`, `casca`).

No GitHub Actions, o job `front` roda o build de produção e os testes, e publica a cobertura como artefato
`cobertura-front`.

## Rodar em casa (Docker, HTTPS e backup)

Em casa o app roda **neste notebook**, com a tampa fechada, para duas pessoas, e só é acessível pela rede do
Tailscale (nunca pela internet aberta). Tudo o que é preciso fica em `casa/`:

```
casa/compose.yaml          # banco + API + nginx (projeto "financas-casa")
casa/.env.example          # chaves do casa/.env (gerado por scripts/gerar-env.sh, fora do Git)
casa/scripts/              # gerar-env, fumaca, backup, verificar-backup, restaurar, baixar-do-drive,
                           # atualizar, voltar-versao, status, avisar-falha, redefinir-senha
casa/systemd/              # timer do backup diário (unidades de usuário do systemd)
backend-financas/Dockerfile    # imagem da API (JDK no build, só JRE na execução, usuário sem privilégios)
frontend-financas/Dockerfile   # build do Angular (Node 24) servido pelo nginx sem root
frontend-financas/nginx/       # configuração do nginx (proxy de /api, cache, cabeçalhos de segurança)
```

Como uma requisição chega à API:

```
celular (app Tailscale) ──HTTPS──▶ tailscale serve (no notebook, certificado válido do *.ts.net)
   ──▶ 127.0.0.1:8088 nginx ──/api/...──▶ api:8080 ──▶ db:5432 (rede interna, sem porta no host)
                          └─ resto ────▶ arquivos do Angular (rotas do Angular → index.html)
```

- **Só o nginx tem porta no host**, e só em `127.0.0.1:8088`: nenhum outro aparelho do Wi-Fi alcança o app, a API
  ou o banco. A API e o banco ficam em redes do Docker; a do banco é `internal` (só a API está nela).
- **O nginx repassa `/api/...` sem reescrever o caminho** (`proxy_pass` sem barra no final), porque o cookie do
  refresh token tem `Path=/api/auth`. Cookie, `Authorization` e `X-Financas` passam como vieram, e o `Set-Cookie`
  volta intacto. A API é procurada pelo nome a cada 10 s (`resolver`), então recriar o contêiner dela (atualização)
  não exige reiniciar o nginx.
- **Cache:** `index.html` com `no-cache` (sempre revalidado: é ele que aponta para a versão nova); arquivos com hash no
  nome (`main-XXXXXXXX.js`, `chunk-*`, `styles-*`, `media/`) com cache de 1 ano (`immutable`); um arquivo com hash que
  não existe dá 404, não o `index.html`. Cabeçalhos de segurança no front: CSP só com scripts do próprio site
  (`script-src 'self'`; por isso o `inlineCritical` está desligado no `angular.json`), `X-Frame-Options`, `nosniff`.
- **API:** `/actuator/health` (só `{"status":"UP"}`, sem detalhes; nenhum outro endpoint do actuator exposto) é o
  healthcheck do contêiner. Heap de 55% do limite de 768 MB (sobra memória para o que não é heap).
  `COOKIE_SEGURO=true` fixo no compose (em casa sempre há HTTPS), assim como `SWAGGER_LIGADO=false` (o Swagger é só do
  desenvolvimento).
- **Reinício e logs:** `restart: unless-stopped` (volta sozinho quando o notebook liga ou um contêiner cai; um `stop`
  manual é respeitado); logs com rotação (5 arquivos de 10 MB por contêiner); fuso `America/Sao_Paulo` em todos.
- **Volume do banco externo** (`financas-casa-postgres`, criado à mão): nenhum `docker compose down`, nem com `-v`,
  apaga os dados.

### Preparar o notebook (uma vez)

1. **Não dormir na tomada, com a tampa fechada.** No Cinnamon (sem sudo; na bateria continua suspendendo):

   ```bash
   gsettings set org.cinnamon.settings-daemon.plugins.power lid-close-ac-action 'nothing'
   gsettings set org.cinnamon.settings-daemon.plugins.power sleep-inactive-ac-type 'nothing'
   ```

   Na tela de login (sem ninguém logado) quem manda é o `logind`, que já está com `HandleLidSwitch=ignore` em
   `/etc/systemd/logind.conf`. Para conferir: `grep HandleLidSwitch /etc/systemd/logind.conf`.
2. **Bateria:** ligado na tomada o tempo todo, use o modo de conservação do Lenovo (a carga fica em ~60–80%):
   `echo 1 | sudo tee /sys/bus/platform/drivers/ideapad_acpi/VPC2004:00/conservation_mode` (confira depois de
   reiniciar com `cat` no mesmo arquivo; se voltar a `0`, repita).
3. **Tudo sobe sozinho ao ligar:** o serviço do Docker já liga no boot (`systemctl is-enabled docker` → `enabled`) e
   os contêineres voltam pelo `restart`. O Wi-Fi conecta antes do login (a senha da rede está guardada para todos os
   usuários: `nmcli -g connection.permissions,802-11-wireless-security.psk-flags connection show "<rede>"` → vazio e
   `0`). O Tailscale também liga no boot.
4. **Disco criptografado:** confira com `lsblk -o NAME,TYPE,FSTYPE` (uma linha `crypt` ou `crypto_LUKS` = disco
   criptografado). Hoje este notebook **não** é. Se um dia for, o boot para pedindo a senha do disco e **nada sobe**
   (nem Docker, nem backup) até alguém digitá-la: depois de uma queda de energia, o app fica fora do ar até lá.
5. **Falta de energia:** a bateria segura algumas horas; se ela acabar, o notebook não liga sozinho quando a energia
   volta (veja na BIOS se há "Power on AC"). Ao ligar, tudo sobe sem login, e o backup atrasado roda (passo abaixo).

### Instalar (uma vez)

Um clone **só para rodar**, sempre na `main` (desenvolva em outro clone):

```bash
git clone https://github.com/fabiosilvaresjr/gerenciador-financeiro.git ~/financas-casa
cd ~/financas-casa/casa
scripts/gerar-env.sh                       # casa/.env com segredos novos + ~/financas-dados/senha-do-backup
docker volume create financas-casa-postgres
VERSAO=$(git rev-parse --short HEAD) docker compose up -d --build    # ~5 min na primeira vez
scripts/fumaca.sh http://127.0.0.1:8088    # cadastro, login, cookie, conta, transação, refresh, logout...
```

- O `gerar-env.sh` não mostra os segredos na tela. **Guarde a senha do backup** (`cat ~/financas-dados/senha-do-backup`)
  no seu gerenciador de senhas: sem ela, a cópia do Drive não abre, e ela some junto com o notebook.
- O banco de casa começa **vazio** (é outro volume; o de desenvolvimento continua com os dados de teste).
- A fumaça cria um usuário `fumaca-...` e o apaga no fim. Ela confere também o que **não** pode acontecer: API e banco
  com porta no host, porta 8088 aberta no IP da rede, contêineres rodando como root, Swagger respondendo (pelo nginx
  e dentro do contêiner da API).

### HTTPS pelo Tailscale

Por que Tailscale (e não um Caddy com certificado próprio): o certificado é válido (Let's Encrypt, para
`<máquina>.<sua-rede>.ts.net`), então nada precisa ser instalado nos celulares — com o Caddy, cada celular teria
que confiar numa autoridade certificadora criada no notebook, que, se vazasse, poderia se passar por qualquer site
para eles. Ninguém de fora da sua rede Tailscale alcança o app, e nenhuma porta é aberta no roteador. Em troca, o
app do Tailscale precisa estar ligado nos celulares (o iPhone aceita uma VPN por vez), o Tailscale é um serviço de
terceiros, e o nome da máquina aparece nos registros públicos de certificados (só o nome; ela continua inacessível).

1. Instale no notebook (comandos do repositório oficial do Tailscale para o Ubuntu 24.04, base do Mint 22) e entre
   na sua conta: `sudo tailscale up`. Depois `sudo tailscale set --operator=$USER`, para os próximos comandos não
   precisarem de sudo.
2. No painel do Tailscale (login.tailscale.com → **DNS**): **MagicDNS** ligado e **HTTPS Certificates** habilitado.
3. Publique o nginx só na rede do Tailscale:

   ```bash
   tailscale serve --bg --https=443 http://127.0.0.1:8088   # --bg: continua depois de reiniciar
   tailscale serve status                                    # mostra o endereço https://...ts.net
   ```

   **Nunca use `tailscale funnel`** (ele publica na internet; o `status.sh` alerta se estiver ligado).
4. Ponha o endereço em `ENDERECO_HTTPS=` no `casa/.env` e rode `scripts/fumaca.sh` de novo (agora pelo HTTPS).
5. **Seu celular:** app Tailscale com a sua conta → abra o endereço `https://...ts.net` e "adicione à tela de início".
6. **Segunda pessoa (a confirmar no primeiro teste com a segunda pessoa):** este passo segue a documentação do
   Tailscale e ainda não foi testado. Ela **não entra** na sua rede; você **compartilha o notebook** com ela (painel →
   Machines → a máquina → **Share**). Ela cria uma conta Tailscale própria, aceita o convite e usa o app Tailscale no
   celular dela. Pela documentação, o endereço é o **nome completo** (`https://<máquina>.<sua-rede>.ts.net`; o nome
   curto não serviria para máquinas compartilhadas), e o MagicDNS precisa estar ligado na rede **dela** (é o padrão
   em contas novas). A máquina compartilhada fica em quarentena: responde ao celular dela, mas não abre conexões para
   os aparelhos dela. Se você um dia trocar as regras de acesso (ACL) do padrão "tudo liberado", libere a porta 443
   do notebook para `autogroup:shared`. No teste, confira no celular dela: cadeado válido, login e F5 continuando
   logado; se não abrir, não dependa disso até resolver.

O cookie do refresh token sai com `Secure` (`COOKIE_SEGURO=true` fixo no compose): no `http://` puro ele não
funcionaria, e não existe `http://` aberto na rede. O `.env` de desenvolvimento não muda.

### Backup

Todo dia às 03:30 (`casa/systemd/financas-backup.timer`; se o notebook estava desligado, roda assim que ele ligar):

1. `pg_dump` de dentro do contêiner do banco, mais um `.contagens` (linhas de cada tabela e a última migration);
2. **verificação**: restaura num PostgreSQL descartável (sem volume, sem rede) e compara as contagens — todo backup
   prova que restaura; arquivo pela metade (`.parcial`) nunca conta como backup;
3. retenção por **quantidade** (se os backups pararem, os antigos não são apagados): 14 diários, 24 mensais (o
   primeiro de cada mês, como link, sem ocupar espaço), 10 de antes de atualizar, 10 de antes de restaurar;
4. **cópia fora do notebook:** `tar` + `gpg` (AES-256, com a senha do backup) e `rclone copy` para o Google Drive.
   Sempre `copy`, **nunca `sync`**: apagar ou estragar a pasta local não apaga nada no Drive. O Drive guarda tudo
   (os arquivos são pequenos; limpe à mão se um dia quiser);
5. se qualquer passo falhar, o systemd avisa no celular pelo **ntfy** (mensagem sem dados: só "o backup falhou").

Os backups ficam em `~/financas-dados/backups/` (fora do volume do Docker e do clone), com permissão só para você.

**Configurar (uma vez):**

```bash
sudo apt install rclone
rclone config          # n → nome: financas-drive → tipo: drive → client_id/secret vazios →
                       # scope: drive.file (só enxerga os arquivos que ele mesmo criar) → resto padrão →
                       # autorizar no navegador
# no casa/.env:  RCLONE_DESTINO=financas-drive:financas-backups
mkdir -p ~/.config/systemd/user && cp ~/financas-casa/casa/systemd/financas-* ~/.config/systemd/user/
systemctl --user daemon-reload && systemctl --user enable --now financas-backup.timer
loginctl enable-linger $USER   # o backup roda sem ninguém logado (se pedir senha: sudo loginctl enable-linger $USER)
~/financas-casa/casa/scripts/backup.sh manual     # primeiro backup, já com a cópia no Drive
```

**Aviso pelo ntfy:** instale o app ntfy no celular e assine o tópico que está em `NTFY_TOPICO` no `casa/.env`
(longo e aleatório: quem souber o tópico só fica sabendo que um backup falhou). Teste com
`casa/scripts/avisar-falha.sh "Teste do aviso"`. **O aviso não cobre o notebook desligado ou sem internet** (nada
roda, nada avisa): por isso o `status.sh` entra no hábito mensal abaixo.

### Restaurar

```bash
cd ~/financas-casa/casa
ls ~/financas-dados/backups/diarios/                        # escolha o backup
scripts/restaurar.sh ~/financas-dados/backups/diarios/financas-AAAA-MM-DD_HHMMSS.dump
```

O `restaurar.sh` verifica o arquivo num banco descartável, pede para digitar `RESTAURAR`, faz um backup do estado
atual (`antes-de-restaurar/`, só local), para a API e o nginx, restaura num banco **novo** e confere as contagens
(o banco atual ainda está intacto), troca os nomes (`financas` → `financas_anterior`, apagado na próxima
restauração) e sobe a API. Se o backup for de uma versão mais antiga, o Flyway aplica as migrations que faltam.
**Tudo o que foi lançado depois do backup se perde.**

**A partir da cópia do Drive** (teste de vez em quando, e é o caminho se o notebook se perder):

```bash
scripts/baixar-do-drive.sh                                   # lista os backups no Drive
scripts/baixar-do-drive.sh diarios/financas-AAAA-MM-DD_HHMMSS.tar.gpg   # baixa, descriptografa, confere e verifica
scripts/restaurar.sh ~/financas-dados/baixados/financas-AAAA-MM-DD_HHMMSS/financas-AAAA-MM-DD_HHMMSS.dump
```

Num notebook novo: instale como acima (clone, `gerar-env.sh`, volume, `up`), copie a **senha do backup** do
gerenciador de senhas para `~/financas-dados/senha-do-backup`, configure o `rclone` com a mesma conta do Google e
use os dois comandos acima.

### Atualizar para uma versão nova

Depois do merge na `main`:

```bash
~/financas-casa/casa/scripts/atualizar.sh
```

1. confere que o clone está na `main` e sem alterações; `git pull --ff-only`; mostra os commits e as **migrations
   novas**;
2. backup `antes-de-atualizar` (verificado e copiado para o Drive); se falhar, para aqui;
3. build das imagens (`--pull`: bases atualizadas), etiquetadas com o commit; a versão em uso guarda a etiqueta dela;
4. `docker compose up -d`: a API reinicia (~1 min fora do ar) e o Flyway aplica as migrations. No PostgreSQL cada
   migration é uma transação: uma que falha é desfeita inteira e a API não sobe;
5. espera a API e o nginx ficarem saudáveis e roda a fumaça;
6. se algo falhar, **mostra** os comandos para voltar (não volta sozinho, porque restaurar apaga o que veio depois):
   `scripts/voltar-versao.sh <commit anterior>` e, se havia migrations novas, `scripts/restaurar.sh <backup de antes>`.

`voltar-versao.sh` sem argumentos lista as versões guardadas. Ele não mexe no banco: a versão antiga sobe com o banco
mais novo se a migration só acrescentou coisas (o Flyway ignora migrations "do futuro"); se ela renomeou ou apagou
algo que a versão antiga usa, a API antiga não sobe e é preciso restaurar o backup de antes. Para atualizar as imagens
base sem commit novo: `atualizar.sh --forcar`. Uma aba aberta durante a atualização pode falhar ao abrir uma tela
(o pedaço antigo do Angular não existe mais): um F5 resolve.

### Dia a dia

```bash
cd ~/financas-casa/casa
scripts/status.sh                       # versão, contêineres, último backup, cópia no Drive, timer, disco, HTTPS
docker compose logs --tail 100 api      # logs (também db e web)
docker compose restart api              # reiniciar só a API
docker compose stop / docker compose up -d   # parar tudo / subir de novo
```

**Hábito mensal** (5 minutos): `scripts/status.sh` sem alertas; abrir o app no celular; a cada 3 meses, um
`baixar-do-drive.sh` de um backup recente (prova que a cópia do Drive abre e restaura).

### Esqueci a senha

A API não tem "esqueci minha senha". No notebook:

```bash
cd ~/financas-casa/casa
scripts/redefinir-senha.sh <usuário>    # pede a senha nova duas vezes, sem mostrar na tela
# [...] Senha de '<usuário>' trocada. Sessões encerradas: 2.
```

- A senha segue a regra do cadastro (6 caracteres a 72 bytes) e **todas as sessões do usuário são encerradas** (os
  refresh tokens são revogados na mesma instrução que troca o hash): quem estiver logado, em qualquer aparelho, vai
  ter que entrar de novo. Uma tela já aberta ainda funciona por até 15 minutos (o access token não tem como ser
  revogado) e depois volta para o login. Como vocês dividem o login, a outra pessoa também sai.
- **A senha nunca aparece** em argumento de comando (`ps`), no histórico do shell nem em log: é lida com `read -s` e
  vai pela entrada padrão até a classe `GerarHashDeSenha` da própria API (o mesmo `BCryptPasswordEncoder` do login,
  custo 10), que roda num contêiner **descartável** da imagem da API (`docker compose run --rm`, com `-Xmx64m`), não
  dentro do contêiner da API (limite de 768 MB). O hash também vai para o `psql` pela entrada padrão (`\set`); só o
  nome do usuário vai como variável.
- Usuário que não existe, senhas diferentes ou fora da regra: nada muda, e o script sai com erro.

### Nunca

- redirecionar porta no roteador (nem UPnP) nem usar `tailscale funnel`: o app não deve ficar na internet;
- `docker volume rm financas-casa-postgres` (são os dados; o `down -v` não o apaga por ser externo, mas este sim);
- desenvolver no `~/financas-casa` (o `atualizar.sh` recusa um clone com alterações);
- trocar a versão principal do PostgreSQL (`postgres:16` → `17`) só trocando a imagem: os dados do volume não
  abrem em outra versão principal; o caminho é backup → volume novo → restaurar.

### Limites conhecidos

- Os segredos do `casa/.env` aparecem em `docker inspect` para quem está no grupo `docker` (só você).
- Se alguém lançar algo exatamente entre o `pg_dump` e as contagens (às 03:30), a verificação acusa diferença e o
  backup falha (alarme falso; nunca um "ok" falso). O do dia seguinte normalmente passa.
- O Tailscale e a internet são necessários para o celular chegar ao notebook (também em casa) e para renovar o
  certificado (automático, a cada ~90 dias).
