package com.gerenciador.financas.security;

import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.nio.charset.StandardCharsets;

/**
 * Regra da senha num lugar só: usada pelo cadastro (RegisterRequestDTO), pelo PasswordEncoder da API
 * (SecurityConfig) e pela ferramenta de redefinir senha em casa (ferramentas.GerarHashDeSenha).
 *
 * O BCrypt só usa os primeiros 72 BYTES da senha, e o BCryptPasswordEncoder recusa (exceção) senhas
 * maiores. Em UTF-8, letra com acento ou "ç" ocupa 2 bytes (emoji, 4): 72 caracteres com acentos passam
 * de 72 bytes. Por isso o máximo é contado em bytes, não em caracteres.
 */
public final class RegraDaSenha {

    public static final int MINIMO_DE_CARACTERES = 6;
    public static final int MAXIMO_DE_BYTES = 72;

    private RegraDaSenha() {
    }

    /** O mesmo codificador para o login da API e para a ferramenta: BCrypt, custo 10, prefixo $2a$. */
    public static PasswordEncoder codificador() {
        return new BCryptPasswordEncoder();
    }

    public static boolean cabeNoBcrypt(String senha) {
        return senha.getBytes(StandardCharsets.UTF_8).length <= MAXIMO_DE_BYTES;
    }
}
