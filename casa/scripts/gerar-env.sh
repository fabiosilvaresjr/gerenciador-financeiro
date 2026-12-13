#!/usr/bin/env bash
# Cria o casa/.env com segredos novos e aleatórios (senha do banco, segredo do JWT, tópico do ntfy) e o
# arquivo com a senha que criptografa os backups. Não sobrescreve nada que já exista.
# Os segredos não aparecem na tela.
#
# Uso: gerar-env.sh

source "$(dirname "${BASH_SOURCE[0]}")/comum.sh"

umask 077  # arquivos novos só para o seu usuário (600)

if [[ -e "$ARQUIVO_ENV" ]]; then
    log "Já existe $ARQUIVO_ENV: nada foi mudado."
else
    cat > "$ARQUIVO_ENV" <<EOF
# Segredos do Finanças em casa (fora do Git). Gerado por scripts/gerar-env.sh em $(date +%F).
# São DIFERENTES dos de desenvolvimento (backend-financas/.env).

# Banco: o usuário e a senha são gravados no volume na PRIMEIRA subida; trocar aqui depois não muda o banco.
DB_USER=financas
DB_PASSWORD=$(openssl rand -hex 32)

# Segredo do JWT (>= 256 bits). Trocar desloga todo mundo.
JWT_SECRET=$(openssl rand -base64 64 | tr -d '\n')

# Aviso de backup com falha no celular (app ntfy, assine este tópico). Longo e aleatório: quem souber
# o tópico só fica sabendo que um backup falhou (a mensagem não leva dados).
NTFY_SERVIDOR=https://ntfy.sh
NTFY_TOPICO=financas-$(openssl rand -hex 24)

# Onde ficam os backups (fora do volume do Docker e fora deste clone).
PASTA_DOS_BACKUPS=\$HOME/financas-dados/backups
# Senha que criptografa a cópia do Drive. GUARDE uma cópia no seu gerenciador de senhas.
ARQUIVO_SENHA_DO_BACKUP=\$HOME/financas-dados/senha-do-backup
# Cópia fora do notebook: <remote do rclone>:<pasta>. Vazio = sem cópia (o status.sh avisa).
RCLONE_DESTINO=

# Endereço HTTPS do Tailscale (usado pela fumaça), ex.: https://fabio-note.tail1234.ts.net
ENDERECO_HTTPS=
EOF
    log "Criado $ARQUIVO_ENV (permissão 600)."
fi

senha="$(valor_do_env ARQUIVO_SENHA_DO_BACKUP "$HOME/financas-dados/senha-do-backup")"
if [[ -e "$senha" ]]; then
    log "Já existe $senha: nada foi mudado."
else
    mkdir -p "$(dirname "$senha")"
    chmod 700 "$(dirname "$senha")"
    openssl rand -base64 32 > "$senha"
    log "Criada a senha dos backups em $senha (permissão 600)."
    log "GUARDE uma cópia no gerenciador de senhas: sem ela, a cópia do Drive não abre."
fi
