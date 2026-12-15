package com.gerenciador.financas.controller;

import com.gerenciador.financas.IntegracaoTestBase;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * O limite da senha no cadastro é de 72 BYTES (UTF-8), o limite do BCrypt, e não de 72 caracteres: com
 * acento, 37 caracteres já são 74 bytes, que o BCryptPasswordEncoder recusa (antes da correção: 500).
 * Cada caso é descrito como "texto repetido × vezes".
 */
class LimiteDaSenhaIntegracaoTest extends IntegracaoTestBase {

    private static String senha(String caso) {
        String[] partes = caso.split("×");
        return partes[0].repeat(Integer.parseInt(partes[1]));
    }

    private static String corpo(String senha) {
        return """
                {"username": "maria", "email": "maria@exemplo.com", "password": "%s"}
                """.formatted(senha);
    }

    @ParameterizedTest
    @ValueSource(strings = {"a×72", "ç×36", "😀×18", "a×6"})
    void senhaDeAte72BytesEntraEOLoginFunciona(String caso) throws Exception {
        String senha = senha(caso);
        assertThat(senha.getBytes(StandardCharsets.UTF_8).length).isLessThanOrEqualTo(72);

        mockMvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content(corpo(senha)))
                .andExpect(status().isCreated());
        assertThat(login("maria", senha)).isNotBlank();
    }

    @ParameterizedTest
    // ç×37 e 😀×19 têm menos de 72 caracteres (37 e 38 no String.length()), mas passam de 72 bytes.
    @ValueSource(strings = {"a×73", "ç×37", "😀×19", "aé×25"})
    void senhaComMaisDe72BytesResponde400NoCampoSenha(String caso) throws Exception {
        String senha = senha(caso);
        assertThat(senha.getBytes(StandardCharsets.UTF_8).length).isGreaterThan(72);

        mockMvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content(corpo(senha)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.campos[*].campo", hasItem("password")))
                .andExpect(jsonPath("$.campos[*].mensagem", hasItem(
                        "A senha deve ter no máximo 72 bytes: até 72 caracteres sem acento (letras com acento contam como 2)")));
        assertThat(jdbcTemplate.queryForObject("SELECT count(*) FROM usuarios", Integer.class)).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {"a×5", "ç×5"})
    void senhaCurtaContinuaContandoCaracteres(String caso) throws Exception {
        // "ç×5" tem 10 bytes, mas só 5 caracteres: continua curta.
        mockMvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content(corpo(senha(caso))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.campos[*].mensagem", hasItem("A senha deve ter no mínimo 6 caracteres")));
    }
}
