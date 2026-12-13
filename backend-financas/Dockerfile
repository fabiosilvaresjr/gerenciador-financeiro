# Imagem da API (item 22). Duas etapas: a primeira compila com o JDK; a segunda só tem o JRE e o jar.
# Build (a partir da raiz do repositório, quem chama é o casa/compose.yaml):
#   docker build -t financas-api backend-financas

# ---------- Etapa 1: build ----------
FROM eclipse-temurin:21-jdk AS build
WORKDIR /src

# Primeiro só o que define as dependências: se o código mudar e o pom não, o Docker reaproveita esta
# camada. O cache do ~/.m2 (--mount=type=cache) fica entre builds, fora da imagem final.
COPY mvnw pom.xml ./
COPY .mvn .mvn
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q dependency:go-offline

# Os testes NÃO rodam aqui: são de integração com Testcontainers (precisam de Docker dentro do build).
# Quem garante os testes é o CI, que roda ./mvnw verify em todo PR antes do merge na main.
COPY src src
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q package -DskipTests \
    && cp target/financas-*.jar /financas.jar

# ---------- Etapa 2: execução ----------
FROM eclipse-temurin:21-jre

# Usuário de sistema sem privilégios (sem senha, sem shell de login, sem home).
RUN groupadd --system financas \
    && useradd --system --gid financas --no-create-home --shell /usr/sbin/nologin financas

WORKDIR /app
COPY --from=build /financas.jar /app/financas.jar

USER financas
EXPOSE 8080

# Heap = 55% do limite de memória do contêiner (768 MB no compose → ~420 MB): o resto fica para o que
# não é heap (metaspace, threads, buffers, código compilado). Sem memória, a JVM sai e o Docker reinicia.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=55 -XX:+ExitOnOutOfMemoryError"

# "UP" só quando a aplicação e o banco respondem. start-period: tempo para subir (e rodar migrations)
# antes de as falhas contarem.
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
    CMD curl -fsS http://localhost:8080/actuator/health || exit 1

# Commit desta versão (o atualizar.sh passa VERSAO=<commit>); fica como etiqueta da imagem, para o
# status.sh mostrar o que está rodando e o atualizar.sh saber para qual versão voltar.
ARG VERSAO=local
LABEL financas.versao=$VERSAO

ENTRYPOINT ["java", "-jar", "/app/financas.jar"]
