# Funções e variáveis comuns aos scripts de casa/scripts (carregado com ".", não é executado sozinho).
# Nenhum script lê as senhas do banco nem o segredo do JWT: o que precisa do banco roda DENTRO do
# contêiner, que já tem o usuário em $POSTGRES_USER.

set -euo pipefail

PASTA_SCRIPTS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PASTA_CASA="$(dirname "$PASTA_SCRIPTS")"
PASTA_REPOSITORIO="$(dirname "$PASTA_CASA")"
ARQUIVO_ENV="$PASTA_CASA/.env"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }
erro() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] ERRO: $*" >&2; }

# Lê UMA chave do casa/.env sem executar o arquivo (nada de "source": um valor com $ ou ` não roda).
# Uso: valor_do_env CHAVE [padrão]
valor_do_env() {
    local chave="$1" padrao="${2-}" valor=""
    if [[ -f "$ARQUIVO_ENV" ]]; then
        valor="$(sed -n "s/^${chave}=//p" "$ARQUIVO_ENV" | tail -n 1)"
    fi
    # Aceita "~/..." e "$HOME/..." nos caminhos do .env.
    valor="${valor/#\~/$HOME}"
    valor="${valor/#\$HOME/$HOME}"
    echo "${valor:-$padrao}"
}

PASTA_DOS_BACKUPS="$(valor_do_env PASTA_DOS_BACKUPS "$HOME/financas-dados/backups")"
ARQUIVO_SENHA_DO_BACKUP="$(valor_do_env ARQUIVO_SENHA_DO_BACKUP "$HOME/financas-dados/senha-do-backup")"
RCLONE_DESTINO="$(valor_do_env RCLONE_DESTINO "")"
PORTA_LOCAL="$(valor_do_env PORTA_LOCAL 8088)"

# docker compose sempre com o compose.yaml e o .env desta pasta, de onde quer que o script seja chamado.
compose() {
    docker compose --project-directory "$PASTA_CASA" -f "$PASTA_CASA/compose.yaml" "$@"
}

# SQL no banco do Finanças, de dentro do contêiner (saída sem cabeçalho, campos separados por "|").
# Uso: sql_no_banco "SELECT ..." [banco]
sql_no_banco() {
    local banco="${2:-financas}"
    compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$1" -v ON_ERROR_STOP=1 -At -c "$2"' _ "$banco" "$1"
}

# Linhas por tabela do schema public + a última migration aplicada. É o "retrato" que acompanha cada
# backup e que a verificação compara depois de restaurar. Uma consulta só (query_to_xml conta cada tabela).
SQL_CONTAGENS="
SELECT table_name || '|' ||
       (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text
  FROM information_schema.tables
 WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
UNION ALL
SELECT 'migracao|' || COALESCE((SELECT version FROM flyway_schema_history WHERE success ORDER BY installed_rank DESC LIMIT 1), 'nenhuma')
 ORDER BY 1;"

# Commit gravado na etiqueta da imagem (ver os Dockerfiles). Uso: versao_da_imagem financas-api:atual
versao_da_imagem() {
    docker image inspect -f '{{index .Config.Labels "financas.versao"}}' "$1" 2>/dev/null || true
}

# Espera um serviço do compose ficar "healthy". Uso: esperar_saudavel servico [segundos]
esperar_saudavel() {
    local servico="$1" limite="${2:-180}" id estado inicio=$SECONDS
    while (( SECONDS - inicio < limite )); do
        id="$(compose ps -a -q "$servico" 2>/dev/null || true)"
        if [[ -n "$id" ]]; then
            estado="$(docker inspect -f '{{if not .State.Running}}parado{{else if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2>/dev/null || true)"
            [[ "$estado" == "healthy" ]] && return 0
        fi
        sleep 3
    done
    erro "o serviço '$servico' não ficou saudável em ${limite}s (estado: ${estado:-sem contêiner})"
    return 1
}
