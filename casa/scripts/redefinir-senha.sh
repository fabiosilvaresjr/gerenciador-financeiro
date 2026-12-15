#!/usr/bin/env bash
# Redefine a senha de um usuário do Finanças em casa e encerra as sessões dele (refresh tokens).
# É a saída para uma senha esquecida: a API não tem "esqueci minha senha".
#
# Uso: redefinir-senha.sh <usuário>
#   A senha é pedida duas vezes, sem aparecer na tela (read -s).
#
# A senha nunca vai em argumento de comando (aparece no `ps` e no /proc), no histórico do shell
# (só a linha "redefinir-senha.sh <usuário>" vai para lá) nem em log:
#   1. o hash BCrypt é gerado pela própria API (classe GerarHashDeSenha, o mesmo codificador do login),
#      num contêiner DESCARTÁVEL da imagem da API (`compose run --rm`), não dentro do contêiner da API
#      (que tem limite de 768 MB: uma segunda JVM lá dentro poderia derrubá-la). A senha entra pela
#      entrada padrão, com o printf embutido do bash (que não cria processo).
#   2. o hash também vai para o psql pela entrada padrão (\set no começo do SQL); só o nome do usuário
#      vai como variável do psql (-v), porque não é segredo.
#   3. troca do hash e revogação das sessões numa instrução só (atômica).
#
# Código de saída: 0 se trocou; 1 se nada foi alterado (usuário inexistente, senhas diferentes, senha
# recusada, falha no Docker); 2 se o uso estiver errado.

source "$(dirname "${BASH_SOURCE[0]}")/comum.sh"

if [[ $# -ne 1 || -z "$1" ]]; then
    echo "Uso: $(basename "$0") <usuário>" >&2
    exit 2
fi
USUARIO="$1"
CLASSE_DO_HASH="com.gerenciador.financas.ferramentas.GerarHashDeSenha"

# psql no banco do Finanças com o SQL vindo da entrada padrão. O usuário vira a variável :'usuario'
# (o psql põe as aspas, então um nome com ' não quebra o SQL).
psql_com_usuario() {
    compose exec -T db sh -c \
        'psql -U "$POSTGRES_USER" -d financas -X -q -At -v ON_ERROR_STOP=1 -v usuario="$1"' _ "$USUARIO"
}

existe="$(psql_com_usuario <<'SQL'
SELECT count(*) FROM usuarios WHERE username = :'usuario';
SQL
)"
if [[ "$existe" != "1" ]]; then
    erro "o usuário '$USUARIO' não existe. Nada foi alterado."
    exit 1
fi

# IFS= e -r: a senha entra exatamente como foi digitada (espaços nas pontas e \ incluídos).
# Sem terminal (entrada por pipe), o read não mostra o texto do -p.
# No terminal, o read -s não mostra nem a quebra de linha do Enter: pula a linha à mão.
pular_linha() { if [[ -t 0 ]]; then echo >&2; fi; }
IFS= read -rs -p "Nova senha para '$USUARIO': " senha || { pular_linha; erro "senha não lida. Nada foi alterado."; exit 1; }
pular_linha
IFS= read -rs -p "Repita a nova senha: " confirmacao || { pular_linha; erro "senha não lida. Nada foi alterado."; exit 1; }
pular_linha
if [[ "$senha" != "$confirmacao" ]]; then
    unset senha confirmacao
    erro "as duas senhas são diferentes. Nada foi alterado."
    exit 1
fi
unset confirmacao

# Gera o hash (as regras de tamanho são as do cadastro e ficam na classe; ela explica o que recusou).
# -Xmx64m vale mais que o heap de 55% da imagem. A saída de erro (que nunca tem a senha) vai para um
# arquivo e só aparece se algo falhar, sem o aviso "Picked up JAVA_TOOL_OPTIONS" que a JVM sempre dá.
erros_do_java="$(mktemp)"
trap 'rm -f -- "$erros_do_java"' EXIT
if ! hash="$(printf '%s\n' "$senha" | compose run --rm --no-deps -T --entrypoint java api \
        -Xmx64m -cp /app/financas.jar -Dloader.main="$CLASSE_DO_HASH" \
        org.springframework.boot.loader.launch.PropertiesLauncher 2>"$erros_do_java")"; then
    unset senha
    { grep -v '^Picked up JAVA_TOOL_OPTIONS' "$erros_do_java" || true; } >&2
    erro "a senha não foi aceita ou o hash não pôde ser gerado. Nada foi alterado."
    exit 1
fi
unset senha

# Só segue com um hash BCrypt do formato que a API gera ($2a$, custo 10). Também garante que o \set
# abaixo recebe só [./A-Za-z0-9$].
if [[ ! "$hash" =~ ^\$2a\$10\$[./A-Za-z0-9]{53}$ ]]; then
    erro "o hash gerado não tem o formato esperado. Nada foi alterado."
    exit 1
fi

# Uma instrução só: troca o hash e revoga todos os refresh tokens ainda não revogados do usuário (o
# refresh confere o revogado_em de cada token, inclusive na janela de tolerância). Conta como
# "sessões" as famílias que ainda tinham um token utilizável.
resultado="$({ printf "\\\\set hash '%s'\n" "$hash"; cat <<'SQL'
WITH senha AS (
    UPDATE usuarios SET password = :'hash' WHERE username = :'usuario' RETURNING id
), sessoes AS (
    UPDATE refresh_token r SET revogado_em = now()
      FROM senha
     WHERE r.usuario_id = senha.id AND r.revogado_em IS NULL
    RETURNING r.familia, r.usado_em, r.expira_em
)
SELECT (SELECT count(*) FROM senha) || '|' ||
       (SELECT count(DISTINCT familia) FROM sessoes WHERE usado_em IS NULL AND expira_em > now());
SQL
} | psql_com_usuario)"
unset hash

if [[ "${resultado%%|*}" != "1" ]]; then
    erro "a senha de '$USUARIO' não foi trocada (o usuário sumiu no meio?). Resultado: $resultado"
    exit 1
fi
sessoes="${resultado#*|}"

log "Senha de '$USUARIO' trocada. Sessões encerradas: $sessoes."
echo "Quem estiver logado como '$USUARIO' (neste ou em outro aparelho) vai ter que entrar de novo,"
echo "com a senha nova: uma tela já aberta ainda funciona por até 15 minutos e depois volta para o login."
