#!/usr/bin/env bash
# Prova que um backup restaura: sobe um PostgreSQL 16 DESCARTÁVEL (sem volume, sem rede), restaura o
# arquivo nele e compara as linhas de cada tabela (e a última migration) com o .contagens tirado na
# hora do backup. Não toca no banco de verdade. O backup.sh chama este script depois de todo backup.
#
# Uso: verificar-backup.sh ARQUIVO.dump [ARQUIVO.contagens]
#      (sem o segundo argumento, usa o .contagens com o mesmo nome do .dump)

source "$(dirname "${BASH_SOURCE[0]}")/comum.sh"

dump="${1:?uso: verificar-backup.sh ARQUIVO.dump [ARQUIVO.contagens]}"
contagens="${2:-${dump%.dump}.contagens}"

[[ -s "$dump" ]] || { erro "backup não existe ou está vazio: $dump"; exit 1; }
[[ -s "$contagens" ]] || { erro "contagens não existem ou estão vazias: $contagens"; exit 1; }
grep -q '^migracao|' "$contagens" || { erro "contagens sem a linha da migration: $contagens"; exit 1; }

nome_conteiner="financas-verificacao-$$"
# --rm: o contêiner some ao parar; sem -v: os dados restaurados somem junto.
parar_conteiner() { docker stop "$nome_conteiner" >/dev/null 2>&1 || true; }
trap parar_conteiner EXIT

log "Verificando $(basename "$dump") num PostgreSQL descartável..."
docker run -d --rm --name "$nome_conteiner" --network none \
    -e POSTGRES_PASSWORD=verificacao -e POSTGRES_DB=verificacao postgres:16 >/dev/null

# Durante a inicialização o PostgreSQL só escuta no socket; em 127.0.0.1 só depois de pronto.
for _ in $(seq 1 60); do
    docker exec "$nome_conteiner" pg_isready -q -h 127.0.0.1 -U postgres 2>/dev/null && break
    sleep 1
done
docker exec "$nome_conteiner" pg_isready -q -h 127.0.0.1 -U postgres \
    || { erro "o PostgreSQL de verificação não subiu"; exit 1; }

# --exit-on-error: qualquer erro na restauração reprova o backup.
if ! docker exec -i "$nome_conteiner" pg_restore -U postgres -d verificacao \
        --no-owner --no-privileges --exit-on-error < "$dump"; then
    erro "pg_restore falhou: o backup NÃO restaura"
    exit 1
fi

restaurado="$(docker exec "$nome_conteiner" psql -U postgres -d verificacao -v ON_ERROR_STOP=1 -At -c "$SQL_CONTAGENS")"

if ! diferencas="$(diff <(sort "$contagens") <(echo "$restaurado" | sort))"; then
    erro "as contagens do backup restaurado não batem (< na hora do backup, > restaurado):"
    echo "$diferencas" >&2
    exit 1
fi

log "OK: restaurou e as contagens batem ($(grep -c . "$contagens") linhas; migration $(sed -n 's/^migracao|//p' "$contagens"))."
