#!/usr/bin/env bash
# Teste de fumaça do Finanças em casa (item 22): passa pelo nginx (ou pelo HTTPS do Tailscale) como o
# navegador faria e confere o caminho inteiro: front, cache, cadastro, login, cookie, refresh, conta,
# transação, saldo, resumo, Swagger desligado e logout. No fim, apaga o usuário de teste direto no banco.
#
# Uso: fumaca.sh [URL]
#   sem URL: ENDERECO_HTTPS do casa/.env, ou http://127.0.0.1:<PORTA_LOCAL> se ele estiver vazio.
# Código de saída: 0 se tudo passou; 1 se algum passo falhou.

source "$(dirname "${BASH_SOURCE[0]}")/comum.sh"

URL="${1:-$(valor_do_env ENDERECO_HTTPS "http://127.0.0.1:$PORTA_LOCAL")}"
URL="${URL%/}"
TMP="$(mktemp -d)"
USUARIO="fumaca-$(openssl rand -hex 6)"
SENHA="$(openssl rand -hex 12)"
HOJE="$(date +%F)"
MES="$(date +%Y-%m)"
passaram=0
falharam=0

apagar_usuario_de_teste() {
    # A API não tem exclusão de usuário: apaga direto no banco, filhos antes do pai (FKs).
    local sub="(SELECT id FROM usuarios WHERE username = '$USUARIO')"
    sql_no_banco "BEGIN;
        DELETE FROM refresh_token WHERE usuario_id = $sub;
        DELETE FROM transacao WHERE usuario_id = $sub;
        DELETE FROM conta WHERE usuario_id = $sub;
        DELETE FROM categoria WHERE usuario_id = $sub;
        DELETE FROM usuario_roles WHERE usuario_id = $sub;
        DELETE FROM usuarios WHERE username = '$USUARIO';
        COMMIT;" >/dev/null 2>&1 \
        && echo "(usuário de teste $USUARIO apagado do banco)" \
        || echo "AVISO: não consegui apagar o usuário de teste $USUARIO (apague à mão)."
    rm -rf -- "$TMP"
}
trap apagar_usuario_de_teste EXIT

conferir() {  # conferir "descrição" comando...
    local descricao="$1"; shift
    if "$@" >/dev/null 2>&1; then
        echo "  OK      $descricao"; passaram=$((passaram + 1))
    else
        echo "  FALHOU  $descricao"; falharam=$((falharam + 1))
    fi
}

# req MÉTODO CAMINHO [corpo-json] [cabeçalho...] → status em $STATUS, corpo em $TMP/corpo, cabeçalhos em $TMP/cab
req() {
    local metodo="$1" caminho="$2" corpo="${3-}"; shift 3 || shift $#
    local args=(-sS -X "$metodo" -o "$TMP/corpo" -D "$TMP/cab" -w '%{http_code}' --max-time 20)
    [[ -n "$corpo" ]] && args+=(-H 'Content-Type: application/json' --data "$corpo")
    local cabecalho
    for cabecalho in "$@"; do args+=(-H "$cabecalho"); done
    STATUS="$(curl "${args[@]}" "$URL$caminho" || echo 000)"
}
# As funções abaixo nunca derrubam o script (set -e): um passo que falha só vira FALHOU na conferência.
cabecalho() { { grep -i "^$1:" "$TMP/cab" || true; } | tail -n 1 | cut -d' ' -f2- | tr -d '\r'; }
json() { python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(eval(sys.argv[2], {}, {"d": d}))' "$TMP/corpo" "$1" 2>/dev/null || true; }
contem() { grep -qi -- "$2" <<<"$1"; }
nao_contem() { ! grep -qi -- "$2" <<<"$1"; }
igual() { [[ "$1" == "$2" ]]; }
cookie_do_refresh() { { grep -i '^set-cookie: refresh_token=' "$TMP/cab" || true; } | tail -n 1 | tr -d '\r' | cut -d' ' -f2-; }
valor_do_cookie() { sed -E 's/^refresh_token=([^;]*).*/\1/' <<<"$1"; }

echo "Fumaça em $URL"

echo "Front (nginx):"
req GET / ""
conferir "/ responde 200 com HTML" igual "$STATUS" 200
conferir "index.html com Cache-Control: no-cache" igual "$(cabecalho Cache-Control)" "no-cache"
conferir "index.html com Content-Security-Policy" contem "$(cabecalho Content-Security-Policy)" "script-src 'self'"
principal="$({ grep -o 'main-[A-Za-z0-9_-]*\.js' "$TMP/corpo" || true; } | head -n 1)"
req GET /transacoes ""
conferir "rota do Angular (/transacoes) devolve o index.html" contem "$(cat "$TMP/corpo")" "<app-root"
conferir "rota do Angular também sem cache" igual "$(cabecalho Cache-Control)" "no-cache"
req GET "/$principal" ""
conferir "$principal: 200 com cache de 1 ano (immutable)" contem "$STATUS $(cabecalho Cache-Control)" "200 public, max-age=31536000, immutable"
req GET /chunk-NAOEXIST.js ""
conferir "arquivo com hash que não existe → 404 (não o index.html)" igual "$STATUS" 404
req GET /actuator/health ""
conferir "/actuator/health não sai pelo nginx (vem o index.html)" nao_contem "$(cat "$TMP/corpo")" '"status"'

echo "Sessão:"
req POST /api/auth/register "{\"username\":\"$USUARIO\",\"email\":\"$USUARIO@fumaca.invalid\",\"password\":\"$SENHA\"}"
conferir "cadastro → 201" igual "$STATUS" 201
req POST /api/auth/login "{\"username\":\"$USUARIO\",\"password\":\"$SENHA\"}"
conferir "login → 200" igual "$STATUS" 200
TOKEN="$(json 'd["token"]')"
conferir "login traz o token no corpo" test -n "$TOKEN"
conferir "login NÃO traz refreshToken no corpo" nao_contem "$(cat "$TMP/corpo")" refreshToken
COOKIE="$(cookie_do_refresh)"
conferir "cookie refresh_token: HttpOnly" contem "$COOKIE" "; HttpOnly"
conferir "cookie refresh_token: SameSite=Strict" contem "$COOKIE" "; SameSite=Strict"
conferir "cookie refresh_token: Path=/api/auth" contem "$COOKIE" "; Path=/api/auth"
conferir "cookie refresh_token: Secure" contem "$COOKIE" "; Secure"
conferir "cookie refresh_token: Max-Age de 7 dias" contem "$COOKIE" "; Max-Age=604800"
REFRESH="$(valor_do_cookie "$COOKIE")"

req POST /api/auth/refresh "" "Cookie: refresh_token=$REFRESH"
conferir "refresh sem X-Financas → 403" igual "$STATUS" 403
req POST /api/auth/refresh "" "Cookie: refresh_token=$REFRESH" "X-Financas: 1"
conferir "refresh com o cookie e X-Financas → 200 (cookie e cabeçalho passaram pelo proxy)" igual "$STATUS" 200
NOVO="$(valor_do_cookie "$(cookie_do_refresh)")"
conferir "refresh devolve um cookie novo" test -n "$NOVO" -a "$NOVO" != "$REFRESH"
NOVO_TOKEN="$(json 'd["token"]')"; TOKEN="${NOVO_TOKEN:-$TOKEN}"

echo "Dados:"
AUTH="Authorization: Bearer $TOKEN"
req GET /api/contas "" "$AUTH"
conferir "contas do cadastro: Carteira" contem "$(cat "$TMP/corpo")" '"nome":"Carteira"'
req POST /api/contas "{\"nome\":\"Banco (fumaça)\",\"tipo\":\"CORRENTE\",\"saldoInicial\":\"100.00\",\"dataSaldoInicial\":\"$HOJE\"}" "$AUTH"
conferir "criar conta → 201" igual "$STATUS" 201
CONTA="$(json 'd["id"]')"; CONTA="${CONTA:-0}"
req POST /api/transacoes "{\"tipo\":\"DESPESA\",\"valor\":\"45.90\",\"data\":\"$HOJE\",\"descricao\":\"Mercado (fumaça)\",\"contaId\":$CONTA}" "$AUTH"
conferir "lançar despesa → 201" igual "$STATUS" 201
req GET "/api/contas/$CONTA" "" "$AUTH"
conferir "saldo da conta: 100,00 − 45,90 = 54,10" igual "$(json 'd["saldoAtual"]')" "54.1"
req GET "/api/resumo?mes=$MES&contaId=$CONTA" "" "$AUTH"
conferir "resumo do mês com contaId (query string passou): despesas 45,90" igual "$(json 'd["totalDespesas"]')" "45.9"

echo "Swagger desligado em casa (item 19):"
req GET /v3/api-docs ""
conferir "/v3/api-docs não sai pelo nginx (vem o index.html)" nao_contem "$(cat "$TMP/corpo")" '"openapi"'
# Dentro do contêiner da API (sem passar pelo nginx): a rota não é pública e nem existe.
status_na_api() { compose exec -T api curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$@" 2>/dev/null || true; }
conferir "API: /v3/api-docs sem token → 401" igual "$(status_na_api http://localhost:8080/v3/api-docs)" 401
conferir "API: /v3/api-docs com token → 404" igual "$(status_na_api -H "$AUTH" http://localhost:8080/v3/api-docs)" 404
conferir "API: /swagger-ui/index.html com token → 404" igual "$(status_na_api -H "$AUTH" http://localhost:8080/swagger-ui/index.html)" 404

echo "Saída:"
req POST /api/auth/logout "" "Cookie: refresh_token=$NOVO" "X-Financas: 1"
conferir "logout → 204" igual "$STATUS" 204
conferir "logout apaga o cookie (Max-Age=0)" contem "$(cookie_do_refresh)" "Max-Age=0"
req POST /api/auth/refresh "" "Cookie: refresh_token=$NOVO" "X-Financas: 1"
conferir "refresh depois do logout → 401" igual "$STATUS" 401

echo "Contêineres (sem root; só o nginx exposto, só em 127.0.0.1):"
# `docker port` lista só as portas publicadas no host (vazio = nenhuma). O contêiner tem que existir.
sem_porta_no_host() { local id; id="$(compose ps -q "$1")"; [[ -n "$id" && -z "$(docker port "$id")" ]]; }
sem_root() { local id; id="$(compose ps -q "$1")"; [[ -n "$id" && "$(docker exec "$id" id -u)" != 0 ]]; }
conferir "API roda sem root" sem_root api
conferir "nginx roda sem root" sem_root web
conferir "API sem porta no host" sem_porta_no_host api
conferir "banco sem porta no host" sem_porta_no_host db
for ip in $(hostname -I); do
    case "$ip" in 172.1[6-9].*|172.2[0-9].*|172.3[01].*|*:*) continue ;; esac  # redes do Docker e IPv6
    conferir "porta $PORTA_LOCAL fechada no IP da rede ($ip)" bash -c "! curl -s --max-time 3 -o /dev/null http://$ip:$PORTA_LOCAL/"
done

echo
echo "Resultado: $passaram passaram, $falharam falharam."
[[ "$falharam" -eq 0 ]]
