package com.gerenciador.financas.ferramentas;

import com.gerenciador.financas.IntegracaoTestBase;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A ferramenta do redefinir-senha.sh: o hash que ela gera tem de ser aceito pelo login da API (mesmo
 * codificador, mesmo custo), a senha só entra pela entrada padrão e as regras são as do cadastro.
 */
class GerarHashDeSenhaTest extends IntegracaoTestBase {

    @Autowired
    private PasswordEncoder codificadorDaApi;

    private record Resultado(int codigo, String saida, String erros) {
    }

    private static Resultado rodar(byte[] entrada, String... args) throws IOException {
        ByteArrayOutputStream saida = new ByteArrayOutputStream();
        ByteArrayOutputStream erros = new ByteArrayOutputStream();
        int codigo = GerarHashDeSenha.executar(args, new ByteArrayInputStream(entrada),
                new PrintStream(saida, true, StandardCharsets.UTF_8), new PrintStream(erros, true, StandardCharsets.UTF_8));
        return new Resultado(codigo, saida.toString(StandardCharsets.UTF_8), erros.toString(StandardCharsets.UTF_8));
    }

    /** Como o script manda: printf '%s\n' "$senha". */
    private static Resultado rodar(String senha) throws IOException {
        return rodar((senha + "\n").getBytes(StandardCharsets.UTF_8));
    }

    private static String hash(Resultado resultado) {
        assertThat(resultado.codigo()).isZero();
        assertThat(resultado.erros()).isEmpty();
        return resultado.saida().strip();
    }

    @Test
    void hashGeradoTrocaASenhaDoLoginDaApi() throws Exception {
        registrar("maria", "maria@exemplo.com", "senha123");
        String hash = hash(rodar("nova senha çã"));

        jdbcTemplate.update("UPDATE usuarios SET password = ? WHERE username = 'maria'", hash);

        assertThat(login("maria", "nova senha çã")).isNotBlank();
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username": "maria", "password": "senha123"}
                                """))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void mesmoAlgoritmoECustoDoCodificadorDaApi() throws Exception {
        String hash = hash(rodar("senha123"));

        // "$2a$10$": BCrypt versão 2a, custo 10. Um custo diferente ainda passaria no matches (o custo vai
        // dentro do hash), por isso o prefixo é comparado com o do codificador da API.
        assertThat(hash).hasSize(60).startsWith("$2a$10$");
        assertThat(hash.substring(0, 7)).isEqualTo(codificadorDaApi.encode("qualquer").substring(0, 7));
        assertThat(codificadorDaApi.matches("senha123", hash)).isTrue();
        assertThat(hash(rodar("senha123"))).isNotEqualTo(hash); // sal novo a cada vez
    }

    @Test
    void soAQuebraDeLinhaDoFimSaiDaSenha() throws Exception {
        String hash = hash(rodar("  com espaços  "));

        assertThat(codificadorDaApi.matches("  com espaços  ", hash)).isTrue();
        assertThat(codificadorDaApi.matches("com espaços", hash)).isFalse();
        // Sem a quebra de linha no fim (entrada que não veio do printf), a senha é a mesma.
        assertThat(codificadorDaApi.matches("senha123",
                hash(rodar("senha123".getBytes(StandardCharsets.UTF_8))))).isTrue();
    }

    @Test
    void senhaComoArgumentoERecusada() throws Exception {
        Resultado resultado = rodar("senha123\n".getBytes(StandardCharsets.UTF_8), "senha123");

        assertThat(resultado.codigo()).isEqualTo(GerarHashDeSenha.SENHA_RECUSADA);
        assertThat(resultado.saida()).isEmpty();
        assertThat(resultado.erros()).contains("entrada padrão").doesNotContain("senha123");
    }

    @ParameterizedTest
    @ValueSource(strings = {"a×72", "ç×36", "😀×18", "a×6"})
    void aceitaOQueOCadastroAceita(String caso) throws Exception {
        String senha = senha(caso);
        assertThat(codificadorDaApi.matches(senha, hash(rodar(senha)))).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"a×73", "ç×37", "😀×19", "a×5", "ç×5", " ×8", "×0"})
    void recusaOQueOCadastroRecusaSemRepetirASenha(String caso) throws Exception {
        String senha = senha(caso);
        Resultado resultado = rodar(senha);

        assertThat(resultado.codigo()).isEqualTo(GerarHashDeSenha.SENHA_RECUSADA);
        assertThat(resultado.saida()).isEmpty();
        assertThat(resultado.erros()).isNotBlank();
        if (!senha.isBlank()) {
            assertThat(resultado.erros()).doesNotContain(senha);
        }
    }

    @Test
    void recusaDuasLinhasETextoQueNaoEUtf8() throws Exception {
        Resultado duasLinhas = rodar("senha123\noutra-linha");
        assertThat(duasLinhas.codigo()).isEqualTo(GerarHashDeSenha.SENHA_RECUSADA);
        assertThat(duasLinhas.saida()).isEmpty();

        // "senhaçç" em Latin-1: o "ç" vira um byte só (0xE7), que não é UTF-8 válido.
        Resultado latin1 = rodar("senhaçç\n".getBytes(StandardCharsets.ISO_8859_1));
        assertThat(latin1.codigo()).isEqualTo(GerarHashDeSenha.SENHA_RECUSADA);
        assertThat(latin1.saida()).isEmpty();
    }

    /** "texto×vezes" → o texto repetido (mesmo formato do LimiteDaSenhaIntegracaoTest). */
    private static String senha(String caso) {
        String[] partes = caso.split("×");
        return partes[0].repeat(Integer.parseInt(partes[1]));
    }
}
