#!/usr/bin/env bash
# Atualiza o Finanças em casa para a última versão da main (item 22).
#
#   1. confere que este clone está na main e sem alterações; git pull --ff-only;
#   2. mostra os commits novos e as migrations novas;
#   3. backup "antes-de-atualizar" (verificado); se falhar, para aqui;
#   4. build das imagens (--pull: bases atualizadas), marcadas também com o commit;
#   5. docker compose up -d: a API reinicia e o Flyway aplica as migrations novas;
#   6. espera a API e o nginx ficarem saudáveis e roda a fumaça;
#   7. se algo falhar, mostra como voltar (não volta sozinho: restaurar apaga o que veio depois).
#
# Uso: atualizar.sh            (só faz algo se houver commit novo)
#      atualizar.sh --forcar   (refaz as imagens mesmo sem commit novo; ex.: atualizar as bases)

source "$(dirname "${BASH_SOURCE[0]}")/comum.sh"

forcar="${1-}"
cd "$PASTA_REPOSITORIO"

[[ "$(git branch --show-current)" == "main" ]] || { erro "este clone não está na main"; exit 1; }
[[ -z "$(git status --porcelain)" ]] || { erro "este clone tem alterações; ele é só para rodar (git status)"; exit 1; }

anterior="$(git rev-parse --short HEAD)"
git pull --ff-only --quiet
novo="$(git rev-parse --short HEAD)"

if [[ "$anterior" == "$novo" && "$forcar" != "--forcar" ]]; then
    log "Nada novo na main ($novo). Para refazer as imagens assim mesmo: atualizar.sh --forcar"
    exit 0
fi

if [[ "$anterior" != "$novo" ]]; then
    log "Commits novos ($anterior → $novo):"
    git log --oneline "$anterior..$novo"
    migracoes="$(git diff --name-only "$anterior" "$novo" -- backend-financas/src/main/resources/db/migration)"
    if [[ -n "$migracoes" ]]; then
        log "Migrations novas (rodam quando a API subir; não têm volta sem restaurar o backup):"
        echo "$migracoes"
    fi
fi

saida_backup="$("$PASTA_SCRIPTS/backup.sh" antes-de-atualizar)"
echo "$saida_backup"
backup_antes="$(echo "$saida_backup" | tail -n 1)"

# A versão EM USO (etiqueta da imagem "atual", que pode não ser a do clone: ex. depois de um
# voltar-versao.sh) ganha um nome com o commit dela antes de "atual" passar para a nova.
em_uso="$(versao_da_imagem financas-api:atual)"
if [[ -n "$em_uso" ]]; then
    docker tag financas-api:atual "financas-api:$em_uso"
    docker tag financas-web:atual "financas-web:$em_uso"
fi

log "Construindo as imagens da versão $novo..."
VERSAO="$novo" compose build --pull
docker tag financas-api:atual "financas-api:$novo"
docker tag financas-web:atual "financas-web:$novo"

como_voltar() {
    erro "a atualização para $novo falhou. Para voltar:"
    if [[ -n "$em_uso" ]]; then
        echo "  1. Versão que rodava antes:   $PASTA_SCRIPTS/voltar-versao.sh $em_uso" >&2
    else
        echo "  1. Não havia versão anterior com etiqueta: corrija na main e rode o atualizar.sh de novo." >&2
    fi
    if [[ -n "${migracoes-}" ]]; then
        echo "  2. Havia migrations novas: restaure o backup de antes da atualização:" >&2
        echo "     $PASTA_SCRIPTS/restaurar.sh $backup_antes" >&2
    fi
    echo "  Logs da API: docker compose --project-directory $PASTA_CASA logs --tail 200 api" >&2
}
# Daqui em diante, qualquer saída antes do fim (erro em qualquer comando, por causa do set -e) mostra
# como voltar. (Um trap de EXIT, e não de ERR: o ERR não dispara dentro de funções como a compose.)
atualizado=nao
trap '[[ "$atualizado" == sim ]] || como_voltar' EXIT

log "Subindo a versão $novo (a API fica fora do ar por ~1 minuto)..."
compose up -d
esperar_saudavel api 300
esperar_saudavel web 120

log "Fumaça:"
"$PASTA_SCRIPTS/fumaca.sh"

atualizado=sim
log "Atualizado para $novo. Backup de antes: $backup_antes"
