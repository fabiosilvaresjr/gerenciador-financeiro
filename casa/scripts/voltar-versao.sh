#!/usr/bin/env bash
# Volta as imagens do Finanças para uma versão anterior (as que o atualizar.sh marcou com o commit).
# NÃO mexe no banco. Se a versão nova rodou migrations, o banco continua na versão nova:
#   - a versão antiga da API sobe assim mesmo se a migration só ACRESCENTOU coisas (o Flyway ignora
#     migrations "do futuro" e o Hibernate só confere o que a versão antiga usa);
#   - se a migration mudou algo que a versão antiga usa (coluna renomeada, apagada...), a API antiga não
#     sobe (o Hibernate acusa a diferença): restaure o backup "antes-de-atualizar" (restaurar.sh).
#
# Uso: voltar-versao.sh COMMIT      (ex.: voltar-versao.sh 53ea723)
#      voltar-versao.sh             (lista as versões guardadas)

source "$(dirname "${BASH_SOURCE[0]}")/comum.sh"

versao="${1-}"
if [[ -z "$versao" ]]; then
    echo "Versões guardadas (financas-api):"
    docker image ls financas-api --format '  {{.Tag}}\t{{.CreatedSince}}' | grep -v -w atual || true
    exit 0
fi

for imagem in financas-api financas-web; do
    docker image inspect "$imagem:$versao" >/dev/null 2>&1 || { erro "não existe a imagem $imagem:$versao"; exit 1; }
done

docker tag "financas-api:$versao" financas-api:atual
docker tag "financas-web:$versao" financas-web:atual
log "Subindo a versão $versao..."
compose up -d
esperar_saudavel api 300
esperar_saudavel web 120
log "Rodando a versão $versao. O clone continua na main: para voltar à mais nova, use"
log "voltar-versao.sh <commit mais novo> (ou atualizar.sh --forcar, que refaz as imagens)."
