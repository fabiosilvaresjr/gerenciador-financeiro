#!/usr/bin/env bash
# Como está o Finanças em casa: contêineres, último backup, última cópia fora do notebook, próximo
# backup agendado, espaço em disco e o HTTPS do Tailscale. Rode uma vez por mês (o aviso do ntfy não
# cobre o notebook desligado: se ele não liga, nada roda e nada avisa).
#
# Uso: status.sh

source "$(dirname "${BASH_SOURCE[0]}")/comum.sh"
set +e  # mostra tudo, mesmo que uma parte falhe

alertas=0
alerta() { echo "  ⚠ $*"; alertas=$((alertas + 1)); }

# Idade em horas de um arquivo de marca (o conteúdo é a data). Vazio se não existir.
horas_desde() { [[ -f "$1" ]] && echo $(( ($(date +%s) - $(stat -c %Y "$1")) / 3600 )); }

echo "Versão em uso: $(versao_da_imagem financas-api:atual) (commit; scripts/voltar-versao.sh lista as guardadas)"
echo "Contêineres:"
compose ps --format '  {{.Service}}\t{{.Status}}'
for servico in db api web; do
    id="$(compose ps -a -q "$servico" 2>/dev/null)"
    estado="$( [[ -n "$id" ]] && docker inspect -f '{{if not .State.Running}}parado{{else if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id")"
    [[ "$estado" == "healthy" ]] || alerta "$servico não está saudável (${estado:-parado})"
done

echo "Backup:"
if [[ -f "$PASTA_DOS_BACKUPS/ultimo-backup-ok" ]]; then
    h="$(horas_desde "$PASTA_DOS_BACKUPS/ultimo-backup-ok")"
    echo "  último ok: $(cat "$PASTA_DOS_BACKUPS/ultimo-backup-ok") (há ${h}h)"
    (( h > 48 )) && alerta "o último backup tem mais de 2 dias"
else
    alerta "nenhum backup feito ainda ($PASTA_DOS_BACKUPS)"
fi
echo "  diários: $(ls "$PASTA_DOS_BACKUPS/diarios"/*.dump 2>/dev/null | wc -l), mensais: $(ls "$PASTA_DOS_BACKUPS/mensais"/*.dump 2>/dev/null | wc -l)"

echo "Cópia fora do notebook:"
if [[ -z "$RCLONE_DESTINO" ]]; then
    alerta "RCLONE_DESTINO vazio no casa/.env: os backups só existem neste notebook"
elif [[ -f "$PASTA_DOS_BACKUPS/ultima-copia-fora" ]]; then
    h="$(horas_desde "$PASTA_DOS_BACKUPS/ultima-copia-fora")"
    echo "  última: $(cat "$PASTA_DOS_BACKUPS/ultima-copia-fora") (há ${h}h) em $RCLONE_DESTINO"
    (( h > 48 )) && alerta "a última cópia no Drive tem mais de 2 dias"
else
    alerta "nenhuma cópia enviada ainda para $RCLONE_DESTINO"
fi

echo "Agendamento:"
if systemctl --user list-timers financas-backup.timer --no-legend 2>/dev/null | grep -q financas-backup; then
    systemctl --user list-timers financas-backup.timer --no-legend | awk '{print "  próximo backup: " $1 " " $2 " " $3}'
else
    alerta "timer financas-backup.timer não está ativo (systemctl --user status financas-backup.timer)"
fi
[[ "$(loginctl show-user "$USER" -p Linger --value 2>/dev/null)" == "yes" ]] \
    || alerta "linger desligado: o backup só roda com você logado (loginctl enable-linger $USER)"

echo "Disco:"
uso="$(df --output=pcent "$PASTA_DOS_BACKUPS" 2>/dev/null | tail -n 1 | tr -dc '0-9')"
echo "  $(df -h --output=avail "$PASTA_DOS_BACKUPS" | tail -n 1 | tr -d ' ') livres (${uso}% usado)"
(( ${uso:-0} > 90 )) && alerta "disco com mais de 90% usado"

echo "HTTPS (Tailscale):"
if command -v tailscale >/dev/null; then
    tailscale serve status 2>&1 | sed 's/^/  /'
    tailscale funnel status 2>&1 | grep -qi 'funnel on' && alerta "FUNNEL LIGADO: o app está na internet! (tailscale funnel reset)"
else
    alerta "tailscale não instalado"
fi

echo
(( alertas == 0 )) && echo "Tudo certo." || echo "$alertas alerta(s)."
