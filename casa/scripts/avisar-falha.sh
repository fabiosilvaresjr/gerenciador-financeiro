#!/usr/bin/env bash
# Avisa no celular (ntfy) que o backup falhou. Chamado pelo systemd (OnFailure do financas-backup).
# A mensagem NÃO leva dado nenhum (nem nome de arquivo, nem erro): quem souber o tópico só fica sabendo
# que um backup falhou. O tópico é longo e aleatório (gerar-env.sh) e fica só no casa/.env e no app.
#
# Uso: avisar-falha.sh [mensagem]

source "$(dirname "${BASH_SOURCE[0]}")/comum.sh"

servidor="$(valor_do_env NTFY_SERVIDOR "https://ntfy.sh")"
topico="$(valor_do_env NTFY_TOPICO "")"
mensagem="${1:-O backup do Finanças falhou. Rode o status.sh no notebook.}"

[[ -n "$topico" ]] || { erro "NTFY_TOPICO vazio no casa/.env: ninguém foi avisado"; exit 1; }

# Publicação em JSON (e não pelos cabeçalhos Title/Tags): cabeçalho HTTP não carrega acento ("Finanças").
corpo="$(python3 -c 'import json, sys; print(json.dumps({"topic": sys.argv[1], "title": "Finanças",
    "message": sys.argv[2], "priority": 4, "tags": ["warning"]}))' "$topico" "$mensagem")"
curl -fsS --max-time 20 --retry 3 -H "Content-Type: application/json" -d "$corpo" "$servidor/" >/dev/null
log "Aviso enviado pelo ntfy."
