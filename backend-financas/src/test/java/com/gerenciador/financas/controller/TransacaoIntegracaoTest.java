package com.gerenciador.financas.controller;

import com.gerenciador.financas.IntegracaoTestBase;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class TransacaoIntegracaoTest extends IntegracaoTestBase {

    private String auth;
    private Long categoriaId;

    @Autowired
    private EntityManagerFactory entityManagerFactory;

    @BeforeEach
    void prepararUsuarioECategoria() throws Exception {
        auth = registrarELogar("maria");
        categoriaId = criarCategoria(auth, "Mercado");
    }

    @Test
    void criaTransacao() throws Exception {
        mockMvc.perform(post("/api/transacoes")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transacaoJson("Compras da semana", "123.45", "2026-11-25", "DESPESA", categoriaId, carteira(auth))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").isNumber())
                .andExpect(jsonPath("$.descricao").value("Compras da semana"))
                .andExpect(jsonPath("$.valor").value(123.45))
                .andExpect(jsonPath("$.data").value("2026-11-25"))
                .andExpect(jsonPath("$.tipo").value("DESPESA"))
                .andExpect(jsonPath("$.categoria.id").value(categoriaId))
                .andExpect(jsonPath("$.categoria.nome").value("Mercado"));
    }

    @Test
    void listaTransacoes() throws Exception {
        criarTransacao(auth, "Compras da semana", categoriaId);
        criarTransacao(auth, "Feira", categoriaId);

        mockMvc.perform(get("/api/transacoes").header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));
    }

    @Test
    void buscaTransacaoPorId() throws Exception {
        Long id = criarTransacao(auth, "Compras da semana", categoriaId);

        mockMvc.perform(get("/api/transacoes/{id}", id).header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.descricao").value("Compras da semana"));
    }

    @Test
    void atualizaTransacaoInclusiveACategoria() throws Exception {
        Long id = criarTransacao(auth, "Compras da semana", categoriaId);
        Long salarioId = criarCategoria(auth, "Salário");

        mockMvc.perform(put("/api/transacoes/{id}", id)
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transacaoJson("Salário de novembro", "5000.00", "2026-11-05", "RECEITA", salarioId, carteira(auth))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.descricao").value("Salário de novembro"))
                .andExpect(jsonPath("$.valor").value(5000.00))
                .andExpect(jsonPath("$.data").value("2026-11-05"))
                .andExpect(jsonPath("$.tipo").value("RECEITA"))
                .andExpect(jsonPath("$.categoria.id").value(salarioId));
    }

    @Test
    void excluiTransacao() throws Exception {
        Long id = criarTransacao(auth, "Compras da semana", categoriaId);

        mockMvc.perform(delete("/api/transacoes/{id}", id).header("Authorization", auth))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/transacoes/{id}", id).header("Authorization", auth))
                .andExpect(status().isNotFound());
    }

    @Test
    void buscarTransacaoInexistenteResponde404() throws Exception {
        mockMvc.perform(get("/api/transacoes/{id}", 999999).header("Authorization", auth))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.message").value("Transação não encontrada com o ID: 999999"))
                .andExpect(jsonPath("$.path").value("/api/transacoes/999999"));
    }

    @Test
    void atualizarTransacaoInexistenteResponde404() throws Exception {
        mockMvc.perform(put("/api/transacoes/{id}", 999999)
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transacaoJson("Qualquer", "10.00", "2026-11-25", "DESPESA", categoriaId, carteira(auth))))
                .andExpect(status().isNotFound());
    }

    @Test
    void excluirTransacaoInexistenteResponde404() throws Exception {
        mockMvc.perform(delete("/api/transacoes/{id}", 999999).header("Authorization", auth))
                .andExpect(status().isNotFound());
    }

    @Test
    void criarTransacaoComCategoriaInexistenteResponde404() throws Exception {
        mockMvc.perform(post("/api/transacoes")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transacaoJson("Compras da semana", "10.00", "2026-11-25", "DESPESA", 999999L, carteira(auth))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Categoria não encontrada com o ID: 999999"));
    }

    @Test
    void criarTransacaoInvalidaResponde400ComOsCampos() throws Exception {
        mockMvc.perform(post("/api/transacoes")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"descricao": "", "valor": -5}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Dados inválidos"))
                .andExpect(jsonPath("$.campos[*].campo", hasItem("descricao")))
                .andExpect(jsonPath("$.campos[*].campo", hasItem("valor")))
                .andExpect(jsonPath("$.campos[*].campo", hasItem("data")))
                .andExpect(jsonPath("$.campos[*].campo", hasItem("tipo")))
                // categoriaId não entra: é opcional (sem ela, a transação vai para a "Sem categoria").
                .andExpect(jsonPath("$.campos[*].campo", not(hasItem("categoriaId"))))
                .andExpect(jsonPath("$.campos[*].campo", hasItem("contaId")))
                .andExpect(jsonPath("$.campos[*].mensagem", hasItem("O valor da transação deve ser positivo")));
    }

    // ---------- Limite do valor (NUMERIC(15, 2): 13 dígitos inteiros e 2 decimais) ----------

    // 1.239: antes do @Digits, era gravado como 1.24 e a resposta mostrava 1.239.
    // 100000000000000 (15 dígitos): antes, estourava a coluna e respondia 500.
    private static final String[] VALORES_FORA_DO_LIMITE = {"1.239", "100000000000000"};

    @Test
    void valorForaDoLimiteNoPostResponde400ENaoGrava() throws Exception {
        for (String valor : VALORES_FORA_DO_LIMITE) {
            mockMvc.perform(post("/api/transacoes")
                            .header("Authorization", auth)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(transacaoJson("Fora do limite", valor, "2026-11-25", "DESPESA", categoriaId, carteira(auth))))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.campos[*].campo", hasItem("valor")))
                    .andExpect(jsonPath("$.campos[*].mensagem",
                            hasItem("O valor deve ter no máximo 13 dígitos inteiros e 2 decimais")));
        }
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM transacao", Integer.class)).isZero();
    }

    @Test
    void valorForaDoLimiteNoPutResponde400ENaoAltera() throws Exception {
        Long id = criarTransacao(auth, "Compras", categoriaId); // valor 50.00

        for (String valor : VALORES_FORA_DO_LIMITE) {
            mockMvc.perform(put("/api/transacoes/{id}", id)
                            .header("Authorization", auth)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(transacaoJson("Compras", valor, "2026-11-25", "DESPESA", categoriaId, carteira(auth))))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.campos[*].campo", hasItem("valor")));
        }
        mockMvc.perform(get("/api/transacoes/{id}", id).header("Authorization", auth))
                .andExpect(jsonPath("$.valor").value(50.00));
    }

    @Test
    void maiorValorQueCabeNaColunaEAceito() throws Exception {
        mockMvc.perform(post("/api/transacoes")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transacaoJson("No limite", "9999999999999.99", "2026-11-25", "RECEITA", categoriaId, carteira(auth))))
                .andExpect(status().isCreated());
        assertThat(jdbcTemplate.queryForObject("SELECT valor::text FROM transacao", String.class)).isEqualTo("9999999999999.99");
    }

    @Test
    void listagemBuscaCategoriaEContaJuntoComAsTransacoes() throws Exception {
        // Sem o @EntityGraph do findAll(Specification, Sort), cada categoria e cada conta diferentes da lista
        // custariam uma consulta a mais (N+1). Com ele, o número de consultas não cresce com a lista.
        criarTransacao(auth, "Primeira", categoriaId);
        long consultasComUma = consultasDaListagem(1);

        for (int i = 1; i <= 4; i++) {
            Long outraCategoria = criarCategoria(auth, "Categoria " + i);
            Long outraConta = criarConta(auth, "Conta " + i, "0.00", HOJE);
            lancar(auth, "DESPESA", "10.00", HOJE, outraCategoria, outraConta);
        }
        long consultasComCinco = consultasDaListagem(5);

        assertThat(consultasComCinco).isEqualTo(consultasComUma);
    }

    // Quantas consultas SQL o GET /api/transacoes fez (inclui as do filtro JWT, que são sempre as mesmas).
    private long consultasDaListagem(int transacoesEsperadas) throws Exception {
        Statistics estatisticas = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        estatisticas.clear();
        mockMvc.perform(get("/api/transacoes").header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(transacoesEsperadas)));
        return estatisticas.getPrepareStatementCount();
    }
}
