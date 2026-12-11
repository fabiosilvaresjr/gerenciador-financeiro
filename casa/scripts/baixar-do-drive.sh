#!/usr/bin/env bash
# Baixa um backup da cópia fora do notebook (Google Drive), descriptografa e verifica num PostgreSQL
# descartável. Serve para o teste periódico ("a cópia do Drive restaura?") e para o dia em que o
# notebook se perder (num notebook novo: clone, casa/.env, a senha do backup e o rclone configurados).
#
# Uso: baixar-do-drive.sh              (lista os backups no Drive)
#      baixar-do-drive.sh CAMINHO      (ex.: diarios/financas-2026-12-11_033000.tar.gpg)
# O backup descriptografado fica em ~/financas-dados/baixados/; para usar: restaurar.sh <arquivo.dump>

source "$(dirname "${BASH_SOURCE[0]}")/comum.sh"

[[ -n "$RCLONE_DESTINO" ]] || { erro "RCLONE_DESTINO vazio no casa/.env"; exit 1; }
caminho="${1-}"
if [[ -z "$caminho" ]]; then
    rclone lsf -R --files-only "$RCLONE_DESTINO" | sort
    exit 0
fi

[[ -s "$ARQUIVO_SENHA_DO_BACKUP" ]] || { erro "senha do backup não encontrada: $ARQUIVO_SENHA_DO_BACKUP"; exit 1; }
nome="$(basename "$caminho" .tar.gpg)"
destino="$(dirname "$PASTA_DOS_BACKUPS")/baixados/$nome"
mkdir -p "$destino"
chmod 700 "$(dirname "$destino")"

log "Baixando $caminho..."
rclone copyto "$RCLONE_DESTINO/$caminho" "$destino/$nome.tar.gpg"

log "Descriptografando..."
gpg --batch --quiet --pinentry-mode loopback --no-symkey-cache \
    --passphrase-file "$ARQUIVO_SENHA_DO_BACKUP" --decrypt "$destino/$nome.tar.gpg" \
    | tar -C "$destino" -xf -
(cd "$destino" && sha256sum --quiet -c "$nome.dump.sha256") || { erro "sha256 não confere"; exit 1; }

"$PASTA_SCRIPTS/verificar-backup.sh" "$destino/$nome.dump"
log "Pronto: $destino/$nome.dump (para restaurar: $PASTA_SCRIPTS/restaurar.sh $destino/$nome.dump)"
