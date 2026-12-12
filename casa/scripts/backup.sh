#!/usr/bin/env bash
# Backup do banco do Finanças (item 22).
#
#   1. pg_dump (formato custom) de dentro do contêiner do banco, gravado como .parcial;
#   2. contagens (linhas por tabela + última migration), logo depois do dump;
#   3. verificação: restaura num PostgreSQL descartável e compara as contagens (verificar-backup.sh);
#   4. só então tira o .parcial do nome (arquivo pela metade nunca conta como backup) e grava o sha256;
#   5. o primeiro backup diário de cada mês também vai para mensais/ (link, sem ocupar espaço a mais);
#   6. retenção por QUANTIDADE (se os backups pararem, os antigos não são apagados);
#   7. cópia fora do notebook: tar + gpg (AES-256) + `rclone copy` (nunca sync) para o RCLONE_DESTINO.
#
# Uso: backup.sh [diario|antes-de-atualizar|antes-de-restaurar|manual]   (padrão: manual)
#      COPIA_FORA=nao backup.sh ...   (sem a cópia para o Drive; usado pelo restaurar.sh)
# Saída: imprime o caminho do .dump gravado na última linha. Código de saída ≠ 0 em qualquer falha
# (o timer do systemd então chama o aviso pelo ntfy).

source "$(dirname "${BASH_SOURCE[0]}")/comum.sh"

motivo="${1:-manual}"
case "$motivo" in
    diario|antes-de-atualizar|antes-de-restaurar|manual) ;;
    *) erro "motivo desconhecido: $motivo"; exit 2 ;;
esac

# Quantos manter em cada pasta.
declare -A RETENCAO=([diario]=14 [mensal]=24 [antes-de-atualizar]=10 [antes-de-restaurar]=10 [manual]=10)
declare -A PASTA=([diario]=diarios [mensal]=mensais [antes-de-atualizar]=antes-de-atualizar
                  [antes-de-restaurar]=antes-de-restaurar [manual]=manuais)

destino="$PASTA_DOS_BACKUPS/${PASTA[$motivo]}"
mkdir -p "$destino"
chmod 700 "$PASTA_DOS_BACKUPS"

nome="financas-$(date '+%Y-%m-%d_%H%M%S')"
dump="$destino/$nome.dump"
contagens="$destino/$nome.contagens"

# Se algo falhar no meio, os .parcial não ficam para trás.
limpar_parciais() { rm -f -- "$dump.parcial" "$contagens.parcial"; }
trap limpar_parciais EXIT

# Logo depois de ligar o notebook (timer atrasado), o Docker pode ainda estar subindo o banco.
esperar_saudavel db "${ESPERA_DO_BANCO:-300}"

log "Backup ($motivo): $nome"
compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d financas -Fc' > "$dump.parcial"
[[ -s "$dump.parcial" ]] || { erro "pg_dump gerou um arquivo vazio"; exit 1; }

# Contagens logo depois do dump. Às 03:30 ninguém lança nada; se alguém lançar justo nesse intervalo,
# a verificação acusa diferença (alarme falso), nunca dá um "ok" falso.
sql_no_banco "$SQL_CONTAGENS" > "$contagens.parcial"

"$PASTA_SCRIPTS/verificar-backup.sh" "$dump.parcial" "$contagens.parcial"

mv -- "$contagens.parcial" "$contagens"
mv -- "$dump.parcial" "$dump"
(cd "$destino" && sha256sum "$nome.dump" > "$nome.dump.sha256")
chmod 600 "$dump" "$contagens" "$dump.sha256"
log "Gravado: $dump ($(du -h "$dump" | cut -f1))"

# Primeiro backup diário do mês → também em mensais/ (link físico: mesmo arquivo, sem cópia).
if [[ "$motivo" == "diario" ]]; then
    mensais="$PASTA_DOS_BACKUPS/${PASTA[mensal]}"
    mkdir -p "$mensais"
    if ! compgen -G "$mensais/financas-$(date '+%Y-%m')-*.dump" >/dev/null; then
        ln -- "$dump" "$contagens" "$dump.sha256" "$mensais/"
        log "Também guardado como o backup mensal de $(date '+%Y-%m')."
    fi
fi

# Retenção: mantém os N mais recentes de cada pasta (o nome tem a data, então a ordem é a do nome).
manter_ultimos() {
    local pasta="$1" quantos="$2" antigo
    [[ -d "$pasta" ]] || return 0
    ls -1 "$pasta" | { grep -E '^financas-.*\.dump$' || true; } | sort | head -n "-$quantos" | while read -r antigo; do
        log "Retenção: apagando ${pasta##*/}/$antigo"
        rm -f -- "$pasta/$antigo" "$pasta/${antigo%.dump}.contagens" "$pasta/$antigo.sha256"
    done
}
manter_ultimos "$destino" "${RETENCAO[$motivo]}"
if [[ "$motivo" == "diario" ]]; then
    manter_ultimos "$PASTA_DOS_BACKUPS/${PASTA[mensal]}" "${RETENCAO[mensal]}"
fi

# Cópia fora do notebook (Google Drive). O arquivo sai criptografado: no Drive só fica o .tar.gpg.
if [[ "${COPIA_FORA-}" == "nao" ]]; then
    # O restaurar.sh pede assim: o backup de segurança antes de restaurar não pode depender da
    # internet (ex.: restaurando num notebook novo, ou com o Drive fora do ar).
    log "Cópia fora do notebook pulada (COPIA_FORA=nao)."
elif [[ -z "$RCLONE_DESTINO" ]]; then
    log "AVISO: RCLONE_DESTINO vazio no casa/.env: backup SEM cópia fora do notebook."
else
    [[ -s "$ARQUIVO_SENHA_DO_BACKUP" ]] || { erro "senha do backup não encontrada: $ARQUIVO_SENHA_DO_BACKUP"; exit 1; }
    temporario="$(mktemp -d)"
    trap 'limpar_parciais; rm -rf -- "$temporario"' EXIT
    cifrado="$temporario/$nome.tar.gpg"
    # --no-symkey-cache: o gpg-agent não guarda a senha (o teste de "senha errada" tem que falhar mesmo).
    tar -C "$destino" -cf - "$nome.dump" "$nome.contagens" "$nome.dump.sha256" \
        | gpg --batch --yes --quiet --pinentry-mode loopback --no-symkey-cache \
              --passphrase-file "$ARQUIVO_SENHA_DO_BACKUP" --symmetric --cipher-algo AES256 -o "$cifrado"
    # copy, NUNCA sync: apagar (ou estragar) a pasta local não apaga nada no Drive.
    rclone copy --retries 5 "$cifrado" "$RCLONE_DESTINO/${PASTA[$motivo]}/"
    date '+%Y-%m-%d %H:%M:%S' > "$PASTA_DOS_BACKUPS/ultima-copia-fora"
    log "Cópia criptografada enviada para $RCLONE_DESTINO/${PASTA[$motivo]}/$nome.tar.gpg"
fi

echo "$(date '+%Y-%m-%d %H:%M:%S') $motivo $nome" > "$PASTA_DOS_BACKUPS/ultimo-backup-ok"
echo "$dump"
