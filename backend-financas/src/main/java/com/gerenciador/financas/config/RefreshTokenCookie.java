package com.gerenciador.financas.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * Monta o cookie que leva o refresh token (item 20).
 *
 * O refresh token não vai mais no corpo JSON: fica num cookie que o navegador guarda e manda sozinho.
 * - HttpOnly: o JavaScript da página não consegue ler o cookie. Um script malicioso injetado (XSS)
 *   não rouba o refresh token.
 * - SameSite=Strict: o navegador não manda o cookie em requisições que vêm de outro site (proteção
 *   contra CSRF). Funciona porque o front e a API ficam na mesma origem (proxy).
 * - Path=/api/auth: o cookie só vai para /api/auth/... (refresh e logout), não em toda chamada da API.
 * - Max-Age: a mesma validade do refresh token (7 dias); cada /refresh manda um cookie novo.
 * - Secure: o navegador só manda o cookie por HTTPS. Configurável (COOKIE_SEGURO) porque, em casa,
 *   sem HTTPS, o cookie não iria (exceto em localhost, que o navegador trata como seguro).
 */
@Component
public class RefreshTokenCookie {

    public static final String NOME = "refresh_token";
    public static final String CAMINHO = "/api/auth";

    private final boolean seguro;
    private final Duration validade;

    public RefreshTokenCookie(@Value("${financas.app.cookieSeguro}") boolean seguro,
            @Value("${financas.app.refreshExpirationMs}") long refreshExpirationMs) {
        this.seguro = seguro;
        this.validade = Duration.ofMillis(refreshExpirationMs);
    }

    /** Cookie com um refresh token novo (login e refresh). */
    public ResponseCookie criar(String refreshToken) {
        return base(refreshToken).maxAge(validade).build();
    }

    /** Cookie vazio com Max-Age=0: o navegador apaga o que tinha guardado (logout). */
    public ResponseCookie apagar() {
        return base("").maxAge(Duration.ZERO).build();
    }

    // Os atributos têm que ser os mesmos na criação e na remoção: o navegador identifica o cookie
    // pelo nome + caminho (+ domínio), e só apaga se forem iguais.
    private ResponseCookie.ResponseCookieBuilder base(String valor) {
        return ResponseCookie.from(NOME, valor)
                .httpOnly(true)
                .secure(seguro)
                .sameSite("Strict")
                .path(CAMINHO);
    }
}
