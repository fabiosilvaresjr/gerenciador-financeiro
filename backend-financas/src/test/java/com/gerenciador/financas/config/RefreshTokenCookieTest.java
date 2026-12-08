package com.gerenciador.financas.config;

import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseCookie;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * O atributo Secure do cookie depende da configuração (COOKIE_SEGURO). Teste de unidade, sem Spring:
 * mudar a propriedade num teste de integração criaria outro contexto (mais lento) só para isso.
 * O caso padrão (true) é conferido pelo RefreshTokenIntegracaoTest.
 */
class RefreshTokenCookieTest {

    private static final long SETE_DIAS_EM_MS = 604_800_000L;

    @Test
    void comCookieSeguroFalsoOCookieNaoTemSecure() {
        // Em casa, sem HTTPS (http://192.168.0.10): com Secure, o navegador não mandaria o cookie.
        ResponseCookie cookie = new RefreshTokenCookie(false, SETE_DIAS_EM_MS).criar("abc");

        assertThat(cookie.isSecure()).isFalse();
        assertThat(cookie.toString()).doesNotContain("Secure").contains("HttpOnly").contains("SameSite=Strict");
    }

    @Test
    void comCookieSeguroVerdadeiroOCookieTemSecure() {
        ResponseCookie cookie = new RefreshTokenCookie(true, SETE_DIAS_EM_MS).criar("abc");

        assertThat(cookie.isSecure()).isTrue();
        assertThat(cookie.toString()).contains("; Secure");
    }

    @Test
    void apagarUsaOMesmoCaminhoEMaxAgeZero() {
        ResponseCookie cookie = new RefreshTokenCookie(false, SETE_DIAS_EM_MS).apagar();

        assertThat(cookie.getValue()).isEmpty();
        assertThat(cookie.getMaxAge().getSeconds()).isZero();
        assertThat(cookie.getPath()).isEqualTo("/api/auth");
        assertThat(cookie.isHttpOnly()).isTrue();
    }
}
