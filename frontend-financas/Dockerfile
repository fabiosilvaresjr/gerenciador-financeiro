# Imagem do front (item 22): build do Angular com Node 24, servido pelo nginx, que também repassa
# /api para a API (mesma origem: sem CORS).

# ---------- Etapa 1: build ----------
# Mesma versão principal do .nvmrc.
FROM node:24-alpine AS build
WORKDIR /src

# Dependências primeiro (camada reaproveitada enquanto o package-lock.json não muda).
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

COPY . .
RUN npm run build

# ---------- Etapa 2: execução ----------
# nginx-unprivileged: a imagem oficial da NGINX que roda sem root (porta 8080 dentro do contêiner).
FROM nginxinc/nginx-unprivileged:1.28-alpine

# tzdata: para o TZ=America/Sao_Paulo do compose valer nos logs (a imagem alpine não traz os fusos).
USER root
RUN apk add --no-cache tzdata
USER nginx

COPY nginx/financas.conf /etc/nginx/conf.d/default.conf
COPY nginx/financas-cabecalhos.conf /etc/nginx/financas-cabecalhos.conf
COPY --from=build /src/dist/frontend-financas/browser /usr/share/nginx/html

EXPOSE 8080

# Commit desta versão (ver o Dockerfile do back).
ARG VERSAO=local
LABEL financas.versao=$VERSAO
