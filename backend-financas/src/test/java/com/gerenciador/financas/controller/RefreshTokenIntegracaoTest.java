package com.gerenciador.financas.controller;

import com.gerenciador.financas.IntegracaoTestBase;
import com.jayway.jsonpath.JsonPath;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HexFormat;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Refresh token em cookie HttpOnly (item 20): login, rotação a cada uso, janela de tolerância no
 * reuso, logout, cabeçalho X-Financas, tempos de vida e armazenamento só do hash.
 *
 * Vocabulário: cada login abre uma "sessão" (família de refresh tokens). R1, R2... são os
 * refresh tokens de uma mesma sessão, na ordem em que foram emitidos.
 *
 * O "agora" do RefreshTokenService é o relógio dos testes (RELOGIO): para passar da janela de
 * tolerância (10 s) ou da validade (7 dias), o teste adianta o relógio.
 */
class RefreshTokenIntegracaoTest extends IntegracaoTestBase {

    private static final String MENSAGEM_INVALIDO = "Refresh token inválido ou expirado";
    private static final String COOKIE = "refresh_token";

    @Value("${financas.app.jwtSecret}")
    private String segredoDaAplicacao;

    /** O access token (do corpo JSON) e o refresh token (do cookie) que o login e o refresh devolvem. */
    private record Tokens(String accessToken, String refreshToken) {
    }

    // ---------- Login ----------

    @Test
    void loginDevolveAccessTokenNoCorpoERefreshTokenNoCookie() throws Exception {
        registrar("maria", "maria@exemplo.com", "senha123");

        // O login não exige o cabeçalho X-Financas (não usa o cookie).
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username": "maria", "password": "senha123"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.tipo").value("Bearer"))
                .andExpect(jsonPath("$.username").value("maria"))
                .andExpect(jsonPath("$.refreshToken").doesNotExist())
                .andExpect(cookie().exists(COOKIE))
                .andExpect(cookie().httpOnly(COOKIE, true))
                .andExpect(cookie().secure(COOKIE, true))
                .andExpect(cookie().sameSite(COOKIE, "Strict"))
                .andExpect(cookie().path(COOKIE, "/api/auth"))
                .andExpect(cookie().maxAge(COOKIE, 7 * 24 * 60 * 60))
                // E o cabeçalho cru, do jeito que o navegador recebe.
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("HttpOnly")))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("SameSite=Strict")))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Path=/api/auth")));
    }

    // ---------- Armazenamento e tempos de vida ----------

    @Test
    void bancoGuardaSoOHashDoRefreshToken() throws Exception {
        Tokens tokens = cadastrarELogar("maria");

        String hashGravado = jdbcTemplate.queryForObject("SELECT token_hash FROM refresh_token", String.class);
        assertThat(hashGravado).isEqualTo(sha256(tokens.refreshToken()));

        // A linha inteira convertida em texto não contém o token puro em nenhuma coluna.
        Integer linhasComOTokenPuro = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM refresh_token r WHERE CAST(r AS TEXT) LIKE '%' || ? || '%'",
                Integer.class, tokens.refreshToken());
        assertThat(linhasComOTokenPuro).isZero();
    }

    @Test
    void accessTokenVale15Minutos() throws Exception {
        Claims claims = lerClaims(cadastrarELogar("maria").accessToken());

        long segundos = (claims.getExpiration().getTime() - claims.getIssuedAt().getTime()) / 1000;
        // As datas do JWT são em segundos e o JwtUtils lê o relógio duas vezes: pode dar 1 s a mais.
        assertThat(segundos).isCloseTo(15 * 60, within(1L));
    }

    @Test
    void refreshTokenVale7Dias() throws Exception {
        cadastrarELogar("maria");

        BigDecimal segundos = jdbcTemplate.queryForObject(
                "SELECT EXTRACT(EPOCH FROM (expira_em - criado_em)) FROM refresh_token", BigDecimal.class);
        assertThat(segundos).isEqualByComparingTo(BigDecimal.valueOf(7 * 24 * 60 * 60));
    }

    // ---------- Refresh e rotação ----------

    @Test
    void refreshComOCookieDevolveAccessNovoECookieNovo() throws Exception {
        Tokens r1 = cadastrarELogar("maria");

        MvcResult resultado = refresh(r1.refreshToken())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.refreshToken").doesNotExist())
                .andExpect(cookie().httpOnly(COOKIE, true))
                .andExpect(cookie().sameSite(COOKIE, "Strict"))
                .andExpect(cookie().path(COOKIE, "/api/auth"))
                .andReturn();
        Tokens r2 = lerTokens(resultado);

        assertThat(r2.refreshToken()).isNotEqualTo(r1.refreshToken());
        mockMvc.perform(get("/api/categorias").header("Authorization", "Bearer " + r2.accessToken()))
                .andExpect(status().isOk());
    }

    @Test
    void refreshSemCookieOuComCookieVazioResponde401() throws Exception {
        conferir401(refresh(null));
        conferir401(refresh("")); // cookie presente, sem valor
    }

    @Test
    void refreshTokenDesconhecidoResponde401() throws Exception {
        conferir401(refresh("token-que-nunca-existiu"));
    }

    @Test
    void refreshTokenVencidoResponde401() throws Exception {
        Tokens tokens = cadastrarELogar("maria");
        adiantarRelogio(Duration.ofDays(8));

        conferir401(refresh(tokens.refreshToken()));
    }

    // ---------- Cabeçalho X-Financas ----------

    @Test
    void refreshSemOCabecalhoResponde403ENaoGastaOToken() throws Exception {
        Tokens r1 = cadastrarELogar("maria");

        mockMvc.perform(post("/api/auth/refresh").cookie(new Cookie(COOKIE, r1.refreshToken())))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403))
                .andExpect(jsonPath("$.error").value("Forbidden"))
                .andExpect(jsonPath("$.message").value("Cabeçalho X-Financas obrigatório nesta rota."))
                .andExpect(jsonPath("$.path").value("/api/auth/refresh"))
                .andExpect(jsonPath("$.token").doesNotExist())
                .andExpect(cookie().doesNotExist(COOKIE));
        // Cabeçalho presente, mas vazio: também conta como ausente.
        mockMvc.perform(post("/api/auth/refresh").header("X-Financas", "").cookie(new Cookie(COOKIE, r1.refreshToken())))
                .andExpect(status().isForbidden());

        // O token não foi gasto: com o cabeçalho, ele ainda funciona (primeiro uso, não reuso).
        refreshComSucesso(r1.refreshToken());
        Integer usados = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM refresh_token WHERE usado_em IS NOT NULL", Integer.class);
        assertThat(usados).isEqualTo(1);
    }

    @Test
    void logoutSemOCabecalhoResponde403ENaoEncerraASessao() throws Exception {
        Tokens r1 = cadastrarELogar("maria");

        mockMvc.perform(post("/api/auth/logout").cookie(new Cookie(COOKIE, r1.refreshToken())))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.path").value("/api/auth/logout"));

        refreshComSucesso(r1.refreshToken());
    }

    // ---------- Reuso: janela de tolerância ----------

    @Test
    void reusoDentroDaJanelaDevolveOutroTokenDaMesmaSessao() throws Exception {
        // Duas abas: a primeira troca R1 por R2; a segunda chega 5 s depois, ainda com R1.
        Tokens r1 = cadastrarELogar("maria");
        Tokens r2 = refreshComSucesso(r1.refreshToken());
        adiantarRelogio(Duration.ofSeconds(5));

        Tokens r3 = refreshComSucesso(r1.refreshToken());

        assertThat(r3.refreshToken()).isNotEqualTo(r2.refreshToken());
        // Nada foi revogado, e os dois tokens novos são da mesma família (sessão).
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM refresh_token WHERE revogado_em IS NOT NULL", Integer.class)).isZero();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(DISTINCT familia) FROM refresh_token", Integer.class)).isEqualTo(1);
        refreshComSucesso(r2.refreshToken());
        refreshComSucesso(r3.refreshToken());
    }

    @Test
    void reusoExatamenteNoFimDaJanelaAindaEAceito() throws Exception {
        Tokens r1 = cadastrarELogar("maria");
        refreshComSucesso(r1.refreshToken());
        adiantarRelogio(Duration.ofSeconds(10));

        refreshComSucesso(r1.refreshToken());
    }

    @Test
    void reusoDepoisDaJanelaRevogaASessaoInteira() throws Exception {
        Tokens r1 = cadastrarELogar("maria");
        Tokens r2 = refreshComSucesso(r1.refreshToken());
        adiantarRelogio(Duration.ofSeconds(10).plusMillis(1));

        // R1 reaparece depois da janela: reuso. Responde 401...
        conferir401(refresh(r1.refreshToken()));
        // ...e R2, que ainda não tinha sido usado, também foi revogado (a revogação não foi desfeita
        // pelo rollback da exceção).
        conferir401(refresh(r2.refreshToken()));

        Integer revogados = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM refresh_token WHERE revogado_em IS NOT NULL", Integer.class);
        assertThat(revogados).isEqualTo(2);
    }

    @Test
    void reusoDentroDaJanelaNaoRessuscitaUmaSessaoEncerrada() throws Exception {
        // Sequencial: quem barra é a checagem do token revogado, no começo do rotacionar. A condição
        // "revogadoEm IS NULL" da consulta da janela só atua numa corrida (ver o RefreshTokenRepository).
        Tokens r1 = cadastrarELogar("maria");
        Tokens r2 = refreshComSucesso(r1.refreshToken());
        logout(r2.refreshToken());
        adiantarRelogio(Duration.ofSeconds(2));

        conferir401(refresh(r1.refreshToken()));
    }

    @Test
    void reusoNumaSessaoNaoDerrubaOutraSessao() throws Exception {
        Tokens notebook = cadastrarELogar("maria");
        Tokens celular = logar("maria");

        refreshComSucesso(notebook.refreshToken());
        adiantarRelogio(Duration.ofSeconds(11));
        conferir401(refresh(notebook.refreshToken())); // reuso no notebook, fora da janela

        refreshComSucesso(celular.refreshToken());     // o celular continua funcionando
    }

    // ---------- Logout ----------

    @Test
    void logoutApagaOCookieEDepoisORefreshNaoFunciona() throws Exception {
        Tokens tokens = cadastrarELogar("maria");

        logout(tokens.refreshToken())
                // Mesmo nome e caminho do cookie criado, valor vazio e Max-Age=0: o navegador apaga.
                .andExpect(cookie().value(COOKIE, ""))
                .andExpect(cookie().maxAge(COOKIE, 0))
                .andExpect(cookie().path(COOKIE, "/api/auth"))
                .andExpect(cookie().httpOnly(COOKIE, true));

        conferir401(refresh(tokens.refreshToken()));
    }

    @Test
    void logoutRevogaTodosOsTokensDaSessao() throws Exception {
        Tokens r1 = cadastrarELogar("maria");
        Tokens r2 = refreshComSucesso(r1.refreshToken());

        logout(r2.refreshToken());

        conferir401(refresh(r1.refreshToken()));
        conferir401(refresh(r2.refreshToken()));
        Integer ativos = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM refresh_token WHERE revogado_em IS NULL", Integer.class);
        assertThat(ativos).isZero();
    }

    @Test
    void logoutSemCookieComTokenDesconhecidoOuRepetidoResponde204() throws Exception {
        Tokens tokens = cadastrarELogar("maria");

        logout(null).andExpect(cookie().maxAge(COOKIE, 0));
        logout("");
        logout("token-que-nunca-existiu");
        logout(tokens.refreshToken());
        logout(tokens.refreshToken()); // segunda vez: mesmo resultado
    }

    @Test
    void logoutNumaSessaoNaoDerrubaOutraSessao() throws Exception {
        Tokens notebook = cadastrarELogar("maria");
        Tokens celular = logar("maria");

        logout(notebook.refreshToken());

        refreshComSucesso(celular.refreshToken());
    }

    // ---------- Dono dos dados ----------

    @Test
    void refreshDaAnaGeraAccessTokenDaAna() throws Exception {
        Tokens ana = cadastrarELogar("ana");
        Tokens bruno = cadastrarELogar("bruno");
        criarCategoria("Bearer " + ana.accessToken(), "Mercado da Ana");
        criarCategoria("Bearer " + bruno.accessToken(), "Mercado do Bruno");

        Tokens anaDepoisDoRefresh = refreshComSucesso(ana.refreshToken());

        assertThat(lerClaims(anaDepoisDoRefresh.accessToken()).getSubject()).isEqualTo("ana");
        mockMvc.perform(get("/api/categorias").header("Authorization", "Bearer " + anaDepoisDoRefresh.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].nome", hasItem("Mercado da Ana")))
                .andExpect(jsonPath("$[*].nome", not(hasItem("Mercado do Bruno"))));

        // O token novo foi gravado com a Ana como dona.
        String dono = jdbcTemplate.queryForObject(
                "SELECT u.username FROM refresh_token r JOIN usuarios u ON u.id = r.usuario_id WHERE r.token_hash = ?",
                String.class, sha256(anaDepoisDoRefresh.refreshToken()));
        assertThat(dono).isEqualTo("ana");
    }

    // ---------- Concorrência ----------

    @Test
    void doisRefreshesSimultaneosFuncionamEOReusoDepoisDaJanelaRevoga() throws Exception {
        Tokens r1 = cadastrarELogar("maria");

        // As duas threads esperam o "largada" e chamam o refresh juntas, com o mesmo R1 (duas abas).
        CountDownLatch largada = new CountDownLatch(1);
        Callable<MvcResult> pedirRefresh = () -> {
            largada.await();
            return refresh(r1.refreshToken()).andReturn();
        };
        ExecutorService threads = Executors.newFixedThreadPool(2);
        List<MvcResult> respostas;
        try {
            Future<MvcResult> primeira = threads.submit(pedirRefresh);
            Future<MvcResult> segunda = threads.submit(pedirRefresh);
            largada.countDown();
            respostas = List.of(primeira.get(), segunda.get());
        } finally {
            threads.shutdown();
        }

        // Uma marca R1 como usado; a outra chega com R1 já usado, mas dentro da janela: as duas
        // recebem 200, cada uma com um token novo e diferente, e nada é revogado.
        assertThat(respostas).extracting(r -> r.getResponse().getStatus()).containsExactly(200, 200);
        Tokens a = lerTokens(respostas.get(0));
        Tokens b = lerTokens(respostas.get(1));
        assertThat(a.refreshToken()).isNotEqualTo(b.refreshToken()).isNotEqualTo(r1.refreshToken());
        assertThat(b.refreshToken()).isNotEqualTo(r1.refreshToken());
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM refresh_token WHERE usado_em IS NOT NULL", Integer.class)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM refresh_token WHERE revogado_em IS NOT NULL", Integer.class)).isZero();

        // Passada a janela, R1 reaparece: agora é reuso, e a sessão inteira acaba, inclusive os dois
        // tokens que as abas receberam.
        adiantarRelogio(Duration.ofSeconds(11));
        conferir401(refresh(r1.refreshToken()));
        conferir401(refresh(a.refreshToken()));
        conferir401(refresh(b.refreshToken()));
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM refresh_token WHERE revogado_em IS NULL", Integer.class)).isZero();
    }

    // ---------- Atalhos ----------

    private Tokens cadastrarELogar(String username) throws Exception {
        registrar(username, username + "@exemplo.com", "senha123");
        return logar(username);
    }

    private Tokens logar(String username) throws Exception {
        MvcResult resultado = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username": "%s", "password": "senha123"}
                                """.formatted(username)))
                .andExpect(status().isOk())
                .andReturn();
        return lerTokens(resultado);
    }

    /** POST /api/auth/refresh como o front faz: com o cabeçalho e, se houver, o cookie. */
    private ResultActions refresh(String refreshToken) throws Exception {
        return mockMvc.perform(comCookie(post("/api/auth/refresh").header("X-Financas", "1"), refreshToken));
    }

    private Tokens refreshComSucesso(String refreshToken) throws Exception {
        MvcResult resultado = refresh(refreshToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tipo").value("Bearer"))
                .andReturn();
        return lerTokens(resultado);
    }

    private ResultActions logout(String refreshToken) throws Exception {
        return mockMvc.perform(comCookie(post("/api/auth/logout").header("X-Financas", "1"), refreshToken))
                .andExpect(status().isNoContent());
    }

    private MockHttpServletRequestBuilder comCookie(MockHttpServletRequestBuilder requisicao, String refreshToken) {
        return refreshToken == null ? requisicao : requisicao.cookie(new Cookie(COOKIE, refreshToken));
    }

    private void adiantarRelogio(Duration quanto) {
        RELOGIO.ajustar(RELOGIO.instant().plus(quanto));
    }

    // Sempre a mesma mensagem, qualquer que seja o motivo da recusa.
    private void conferir401(ResultActions resposta) throws Exception {
        resposta.andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.error").value("Unauthorized"))
                .andExpect(jsonPath("$.message").value(MENSAGEM_INVALIDO))
                .andExpect(jsonPath("$.path").value("/api/auth/refresh"))
                .andExpect(jsonPath("$.token").doesNotExist())
                .andExpect(cookie().doesNotExist(COOKIE));
    }

    private Tokens lerTokens(MvcResult resultado) throws Exception {
        String corpo = resultado.getResponse().getContentAsString(StandardCharsets.UTF_8);
        Cookie cookie = resultado.getResponse().getCookie(COOKIE);
        assertThat(cookie).as("cookie %s na resposta", COOKIE).isNotNull();
        return new Tokens(JsonPath.read(corpo, "$.token"), cookie.getValue());
    }

    private Claims lerClaims(String accessToken) {
        return Jwts.parserBuilder()
                .setSigningKey(Keys.hmacShaKeyFor(segredoDaAplicacao.getBytes()))
                .build()
                .parseClaimsJws(accessToken)
                .getBody();
    }

    // Calculado aqui de forma independente do RefreshTokenService, para o teste não depender dele.
    private static String sha256(String valor) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(valor.getBytes(StandardCharsets.UTF_8));
        return HexFormat.of().formatHex(digest);
    }
}
