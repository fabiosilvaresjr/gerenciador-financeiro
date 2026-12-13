#!/usr/bin/env bash
# Restaura um backup no banco do Finanças em casa (item 22). APAGA o que foi lançado depois do backup.
#
#   1. verifica o backup num PostgreSQL descartável (verificar-backup.sh): se não restaura, para aqui;
#   2. pede confirmação (digitar RESTAURAR);
#   3. faz um backup do estado atual (antes-de-restaurar), para poder desfazer;
#   4. para a API e o nginx;
#   5. restaura num banco NOVO (financas_nova) e confere as contagens; o banco atual ainda está intacto;
#   6. troca os nomes: financas → financas_anterior, financas_nova → financas;
#   7. sobe a API (o Flyway aplica as migrations que faltarem, se o backup for de uma versão antiga).
#
# Uso: restaurar.sh ARQUIVO.dump   (o .contagens com o mesmo nome tem que estar ao lado)

source "$(dirname "${BASH_SOURCE[0]}")/comum.sh"

dump="${1:?uso: restaurar.sh ARQUIVO.dump}"
dump="$(realpath -- "$dump")"
contagens="${dump%.dump}.contagens"

"$PASTA_SCRIPTS/verificar-backup.sh" "$dump" "$contagens"

echo
echo "Isto vai SUBSTITUIR o banco do Finanças pelo backup $(basename "$dump")."
echo "Tudo o que foi lançado depois dele se perde (o estado atual fica guardado em antes-de-restaurar/)."
read -r -p "Digite RESTAURAR para continuar: " resposta
[[ "$resposta" == "RESTAURAR" ]] || { echo "Cancelado."; exit 1; }

esperar_saudavel db 120
# Só local: restaurar não pode depender da internet (o Drive recebe os próximos backups normais).
saida_backup="$(COPIA_FORA=nao "$PASTA_SCRIPTS/backup.sh" antes-de-restaurar)"
echo "$saida_backup"
log "Estado atual guardado em: $(echo "$saida_backup" | tail -n 1)"

log "Parando a API e o nginx..."
compose stop web api

# Banco novo do zero (sobra de uma restauração que falhou no meio também é apagada).
sql_no_banco "DROP DATABASE IF EXISTS financas_nova" postgres
compose exec -T db sh -c 'createdb -U "$POSTGRES_USER" financas_nova'

log "Restaurando em financas_nova..."
compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d financas_nova --no-owner --no-privileges --exit-on-error' < "$dump"

if ! diferencas="$(diff <(sort "$contagens") <(sql_no_banco "$SQL_CONTAGENS" financas_nova | sort))"; then
    erro "contagens diferentes depois de restaurar; o banco atual NÃO foi trocado:"
    echo "$diferencas" >&2
    compose up -d
    exit 1
fi

log "Trocando os bancos (o atual vira financas_anterior)..."
sql_no_banco "DROP DATABASE IF EXISTS financas_anterior" postgres
# Ninguém pode estar conectado ao banco renomeado (a API está parada; isto derruba qualquer psql aberto).
sql_no_banco "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'financas' AND pid <> pg_backend_pid()" postgres >/dev/null
sql_no_banco "ALTER DATABASE financas RENAME TO financas_anterior" postgres
sql_no_banco "ALTER DATABASE financas_nova RENAME TO financas" postgres

log "Subindo a API e o nginx..."
compose up -d
esperar_saudavel api 300
esperar_saudavel web 120

log "Restaurado. Contagens agora:"
sql_no_banco "$SQL_CONTAGENS"
log "O banco de antes ficou como 'financas_anterior' (apagado na próxima restauração)."
