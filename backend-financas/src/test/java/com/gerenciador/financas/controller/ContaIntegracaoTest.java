package com.gerenciador.financas.controller;

import com.gerenciador.financas.IntegracaoTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * CRUD de conta (/api/contas), a "Carteira" criada no cadastro e a conta dentro da transação.
 * O isolamento entre usuários fica no IsolamentoIntegracaoTest.
 */
class ContaIntegracaoTest extends IntegracaoTestBase {

    private String auth;

    @BeforeEach
    void prepararUsuario() throws Exception {
        auth = registrarELogar("maria");
    }

    // ---------- Carteira do cadastro ----------

    @Test
    void cadastroCriaACarteiraComSaldoZeroAPartirDeHoje() throws Exception {
        // "Hoje" é o do relógio dos testes (IntegracaoTestBase.HOJE), não o do computador.
        mockMvc.perform(get("/api/contas").header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].nome").value("Carteira"))
                .andExpect(jsonPath("$[0].tipo").value("CARTEIRA"))
                .andExpect(jsonPath("$[0].saldoInicial").value(0))
                .andExpect(jsonPath("$[0].dataSaldoInicial").value(HOJE.toString()))
                .andExpect(jsonPath("$[0].saldoAtual").value(0))
                .andExpect(jsonPath("$[0].transacoesForaDoSaldo").value(0));
    }

    @Test
    void cadaUsuarioGanhaAPropriaCarteira() throws Exception {
        registrarELogar("bruno");

        Integer total = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM conta WHERE nome = 'Carteira'", Integer.class);
        Integer donos = jdbcTemplate.queryForObject("SELECT COUNT(DISTINCT usuario_id) FROM conta", Integer.class);
        assertThat(total).isEqualTo(2);
        assertThat(donos).isEqualTo(2);
    }

    // ---------- CRUD ----------

    @Test
    void criaContaResponde201() throws Exception {
        mockMvc.perform(post("/api/contas")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(contaJson("Nubank", "CORRENTE", "1500.50", "2026-11-01")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").isNumber())
                .andExpect(jsonPath("$.nome").value("Nubank"))
                .andExpect(jsonPath("$.tipo").value("CORRENTE"))
                .andExpect(jsonPath("$.saldoInicial").value(1500.50))
                .andExpect(jsonPath("$.dataSaldoInicial").value("2026-11-01"));
    }

    @Test
    void saldoInicialPodeSerNegativo() throws Exception {
        // Conta que começa no cheque especial.
        mockMvc.perform(post("/api/contas")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(contaJson("Itaú", "CORRENTE", "-200.00", "2026-11-01")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.saldoInicial").value(-200.00));
    }

    @Test
    void listaAsContas() throws Exception {
        criarConta("Nubank", "CORRENTE");
        criarConta("Poupança", "POUPANCA");

        mockMvc.perform(get("/api/contas").header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(3)))
                .andExpect(jsonPath("$[*].nome", containsInAnyOrder("Carteira", "Nubank", "Poupança")));
    }

    @Test
    void buscaContaPorId() throws Exception {
        Long id = criarConta("Nubank", "CORRENTE");

        mockMvc.perform(get("/api/contas/{id}", id).header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.nome").value("Nubank"));
    }

    @Test
    void buscarContaInexistenteResponde404() throws Exception {
        mockMvc.perform(get("/api/contas/{id}", 999999L).header("Authorization", auth))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Conta não encontrada com o ID: 999999"));
    }

    @Test
    void atualizaConta() throws Exception {
        Long id = criarConta("Nubank", "CORRENTE");

        mockMvc.perform(put("/api/contas/{id}", id)
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(contaJson("Nubank Investimentos", "INVESTIMENTO", "300.00", "2026-10-01")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nome").value("Nubank Investimentos"))
                .andExpect(jsonPath("$.tipo").value("INVESTIMENTO"))
                .andExpect(jsonPath("$.saldoInicial").value(300.00))
                .andExpect(jsonPath("$.dataSaldoInicial").value("2026-10-01"));
    }

    @Test
    void excluiContaSemTransacoesResponde204() throws Exception {
        Long id = criarConta("Nubank", "CORRENTE");

        mockMvc.perform(delete("/api/contas/{id}", id).header("Authorization", auth))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/contas/{id}", id).header("Authorization", auth))
                .andExpect(status().isNotFound());
    }

    @Test
    void excluirContaComTransacoesResponde409EMantemAsTransacoes() throws Exception {
        Long categoria = criarCategoria(auth, "Mercado");
        Long transacao = criarTransacao(auth, "Compras", categoria); // vai para a Carteira
        Long carteira = carteira(auth);

        mockMvc.perform(delete("/api/contas/{id}", carteira).header("Authorization", auth))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.message").value("A conta possui transações e não pode ser excluída."));

        mockMvc.perform(get("/api/transacoes/{id}", transacao).header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.conta.id").value(carteira));
    }

    @Test
    void criarContaInvalidaResponde400ComOsCampos() throws Exception {
        mockMvc.perform(post("/api/contas")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"nome": ""}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Dados inválidos"))
                .andExpect(jsonPath("$.campos[*].campo", hasItem("nome")))
                .andExpect(jsonPath("$.campos[*].campo", hasItem("tipo")))
                .andExpect(jsonPath("$.campos[*].campo", hasItem("saldoInicial")))
                .andExpect(jsonPath("$.campos[*].campo", hasItem("dataSaldoInicial")));
    }

    @Test
    void saldoInicialComMaisDeDuasCasasDecimaisResponde400() throws Exception {
        mockMvc.perform(post("/api/contas")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(contaJson("Nubank", "CORRENTE", "10.555", "2026-11-01")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.campos[*].campo", hasItem("saldoInicial")));
    }

    @Test
    void saldoInicialEnviadoComoTextoEAceito() throws Exception {
        // O front manda o dinheiro como texto ("-1500.00"), sem passar por número de ponto
        // flutuante. Se a configuração do Jackson mudar e deixar de aceitar, este teste avisa.
        MvcResult resultado = mockMvc.perform(post("/api/contas")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(contaJson("Nubank", "CARTAO_CREDITO", "\"-1500.00\"", "2026-11-01")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.saldoInicial").value(-1500.00))
                .andReturn();

        Long id = lerId(resultado);
        BigDecimal gravado = jdbcTemplate.queryForObject(
                "SELECT saldo_inicial FROM conta WHERE id = ?", BigDecimal.class, id);
        assertThat(gravado).isEqualByComparingTo("-1500.00");
    }

    @Test
    void saldoInicialEmTextoContinuaValidado() throws Exception {
        // Texto com 3 casas cai no @Digits; vírgula decimal não é número para o Jackson.
        for (String saldo : new String[] {"\"1.239\"", "\"1,50\"", "\"abc\""}) {
            mockMvc.perform(post("/api/contas")
                            .header("Authorization", auth)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(contaJson("Nubank", "CORRENTE", saldo, "2026-11-01")))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.campos[*].campo", hasItem("saldoInicial")));
        }
    }

    // ---------- Conta na transação ----------

    @Test
    void transacaoMostraAContaEmQueAconteceu() throws Exception {
        Long nubank = criarConta("Nubank", "CORRENTE");
        Long categoria = criarCategoria(auth, "Mercado");

        mockMvc.perform(post("/api/transacoes")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transacaoJson("Compras", "80.00", "2026-11-28", "DESPESA", categoria, nubank)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.conta.id").value(nubank))
                .andExpect(jsonPath("$.conta.nome").value("Nubank"))
                .andExpect(jsonPath("$.conta.tipo").value("CORRENTE"))
                // Dentro da transação a conta vem resumida (id, nome, tipo), sem saldo.
                .andExpect(jsonPath("$.conta.saldoInicial").doesNotExist())
                .andExpect(jsonPath("$.conta.dataSaldoInicial").doesNotExist())
                .andExpect(jsonPath("$.conta.saldoAtual").doesNotExist());
    }

    @Test
    void transacaoPodeMudarDeConta() throws Exception {
        Long nubank = criarConta("Nubank", "CORRENTE");
        Long categoria = criarCategoria(auth, "Mercado");
        Long transacao = criarTransacao(auth, "Compras", categoria); // na Carteira

        mockMvc.perform(put("/api/transacoes/{id}", transacao)
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transacaoJson("Compras", "50.00", "2026-11-25", "DESPESA", categoria, nubank)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.conta.id").value(nubank));
    }

    @Test
    void transacaoComContaInexistenteResponde404ENaoGrava() throws Exception {
        Long categoria = criarCategoria(auth, "Mercado");

        mockMvc.perform(post("/api/transacoes")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transacaoJson("Compras", "10.00", "2026-11-28", "DESPESA", categoria, 999999L)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Conta não encontrada com o ID: 999999"));

        Integer total = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM transacao", Integer.class);
        assertThat(total).isZero();
    }

    // ---------- auxiliares ----------

    private Long criarConta(String nome, String tipo) throws Exception {
        MvcResult resultado = mockMvc.perform(post("/api/contas")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(contaJson(nome, tipo, "0.00", "2026-11-01")))
                .andExpect(status().isCreated())
                .andReturn();
        return lerId(resultado);
    }

    private String contaJson(String nome, String tipo, String saldoInicial, String dataSaldoInicial) {
        return """
                {"nome": "%s", "tipo": "%s", "saldoInicial": %s, "dataSaldoInicial": "%s"}
                """.formatted(nome, tipo, saldoInicial, dataSaldoInicial);
    }
}
