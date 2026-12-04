package com.gerenciador.financas.controller;

import com.gerenciador.financas.IntegracaoTestBase;
import com.gerenciador.financas.config.RelogioConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Saldo calculado da conta (item 11).
 *
 * saldoAtual = saldo inicial + receitas − despesas com data entre a dataSaldoInicial e hoje.
 * O "hoje" é o do relógio dos testes (IntegracaoTestBase.HOJE = 2026-06-15). A conta "Nubank" começa
 * com 1000,00 dez dias antes (INICIO = 2026-06-05).
 */
class SaldoContaIntegracaoTest extends IntegracaoTestBase {

    private static final LocalDate INICIO = HOJE.minusDays(10);

    private String auth;
    private Long categoria;
    private Long nubank;

    @BeforeEach
    void prepararContaComMil() throws Exception {
        auth = registrarELogar("maria");
        categoria = criarCategoria(auth, "Mercado");
        nubank = criarConta(auth, "Nubank", "1000.00", INICIO);
    }

    // ---------- Cálculo ----------

    @Test
    void contaSemTransacoesTemSaldoIgualAoInicial() throws Exception {
        // Sem transações o SUM do banco dá NULL; o COALESCE transforma em zero.
        conferirSaldo(nubank, 1000.00, 0);
    }

    @Test
    void receitaSomaEDespesaSubtrai() throws Exception {
        lancar(auth, "RECEITA", "500.00", HOJE.minusDays(5), categoria, nubank);
        lancar(auth, "DESPESA", "200.00", HOJE.minusDays(3), categoria, nubank);

        conferirSaldo(nubank, 1300.00, 0);
    }

    @Test
    void transacaoNoDiaDoSaldoInicialEntraNoSaldo() throws Exception {
        Long transacao = lancar(auth, "DESPESA", "100.00", INICIO, categoria, nubank);

        conferirSaldo(nubank, 900.00, 0);
        conferirForaDoSaldo(transacao, false);
    }

    @Test
    void transacaoDoDiaAnteriorAoSaldoInicialNaoEntraESinaliza() throws Exception {
        // Aceita (201), mas não conta: o saldo inicial já inclui o que aconteceu antes dessa data.
        Long transacao = lancar(auth, "DESPESA", "100.00", INICIO.minusDays(1), categoria, nubank);

        conferirSaldo(nubank, 1000.00, 1);
        conferirForaDoSaldo(transacao, true);
    }

    @Test
    void transacaoDeHojeEntraNoSaldo() throws Exception {
        lancar(auth, "RECEITA", "50.00", HOJE, categoria, nubank);

        conferirSaldo(nubank, 1050.00, 0);
    }

    @Test
    void transacaoFuturaNaoEntraNoSaldoENaoESinalizada() throws Exception {
        // Ainda não aconteceu: fica fora do saldo atual, mas não é um problema a corrigir.
        Long transacao = lancar(auth, "DESPESA", "100.00", HOJE.plusDays(1), categoria, nubank);

        conferirSaldo(nubank, 1000.00, 0);
        conferirForaDoSaldo(transacao, false);
    }

    @Test
    void saldoPodeFicarNegativo() throws Exception {
        Long itau = criarConta(auth, "Itaú", "-200.00", INICIO);
        lancar(auth, "DESPESA", "300.00", HOJE, categoria, itau);

        conferirSaldo(itau, -500.00, 0);
    }

    @Test
    void centavosSomamSemErroDeArredondamento() throws Exception {
        // Com double, 0.10 + 0.20 daria 0.30000000000000004. NUMERIC no banco e BigDecimal no Java dão 0.30.
        Long cofrinho = criarConta(auth, "Cofrinho", "0.00", INICIO);
        lancar(auth, "RECEITA", "0.10", HOJE, categoria, cofrinho);
        lancar(auth, "RECEITA", "0.20", HOJE, categoria, cofrinho);

        conferirSaldo(cofrinho, 0.30, 0);
    }

    @Test
    void transacaoDeOutraContaNaoEntra() throws Exception {
        lancar(auth, "DESPESA", "400.00", HOJE, categoria, carteira(auth));

        conferirSaldo(nubank, 1000.00, 0);
    }

    @Test
    void listagemDeContasTrazOSaldoDeCadaUma() throws Exception {
        lancar(auth, "RECEITA", "70.00", HOJE, categoria, carteira(auth)); // Carteira: 0 + 70
        lancar(auth, "DESPESA", "30.00", HOJE, categoria, nubank);         // Nubank: 1000 − 30

        mockMvc.perform(get("/api/contas").header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.nome == 'Carteira')].saldoAtual", contains(70.0)))
                .andExpect(jsonPath("$[?(@.nome == 'Nubank')].saldoAtual", contains(970.0)));
    }

    @Test
    void carteiraDoCadastroComecaHojeComSaldoZero() throws Exception {
        mockMvc.perform(get("/api/contas/{id}", carteira(auth)).header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dataSaldoInicial").value(HOJE.toString()))
                .andExpect(jsonPath("$.saldoAtual").value(0))
                .andExpect(jsonPath("$.transacoesForaDoSaldo").value(0));
    }

    // ---------- O saldo acompanha as mudanças (porque é calculado, não gravado) ----------

    @Test
    void recuarADataDoSaldoInicialFazATransacaoAnteriorEntrar() throws Exception {
        Long transacao = lancar(auth, "DESPESA", "100.00", INICIO.minusDays(1), categoria, nubank);
        conferirSaldo(nubank, 1000.00, 1);

        mockMvc.perform(put("/api/contas/{id}", nubank)
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"nome": "Nubank", "tipo": "CORRENTE", "saldoInicial": 1000.00, "dataSaldoInicial": "%s"}
                                """.formatted(INICIO.minusDays(2))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.saldoAtual").value(900.00))
                .andExpect(jsonPath("$.transacoesForaDoSaldo").value(0));

        conferirForaDoSaldo(transacao, false);
    }

    @Test
    void moverTransacaoDeContaMudaOSaldoDasDuas() throws Exception {
        Long carteira = carteira(auth);
        Long transacao = lancar(auth, "DESPESA", "100.00", HOJE, categoria, nubank);
        conferirSaldo(nubank, 900.00, 0);

        mockMvc.perform(put("/api/transacoes/{id}", transacao)
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transacaoJson("Lançamento", "100.00", HOJE.toString(), "DESPESA", categoria, carteira)))
                .andExpect(status().isOk());

        conferirSaldo(nubank, 1000.00, 0);
        conferirSaldo(carteira, -100.00, 0);
    }

    @Test
    void excluirTransacaoDevolveOSaldo() throws Exception {
        Long transacao = lancar(auth, "DESPESA", "100.00", HOJE, categoria, nubank);
        conferirSaldo(nubank, 900.00, 0);

        mockMvc.perform(delete("/api/transacoes/{id}", transacao).header("Authorization", auth))
                .andExpect(status().isNoContent());

        conferirSaldo(nubank, 1000.00, 0);
    }

    // ---------- Fuso horário ----------

    @Test
    void hojeEODiaDeBrasiliaENaoODeUtc() throws Exception {
        // 01:00 em UTC do dia 16 = 22:00 do dia 15 em Brasília. Para o usuário ainda é dia 15,
        // então a transação do dia 16 é futura e não pode entrar no saldo; a do dia 15 entra.
        RELOGIO.ajustar(Instant.parse("2026-06-16T01:00:00Z"));
        lancar(auth, "DESPESA", "100.00", LocalDate.of(2026, 6, 16), categoria, nubank);
        lancar(auth, "DESPESA", "10.00", LocalDate.of(2026, 6, 15), categoria, nubank);

        conferirSaldo(nubank, 990.00, 0);
    }

    @Test
    void relogioDaAplicacaoUsaOFusoDeBrasilia() {
        // Os testes trocam o relógio; este confere o relógio de verdade, o da RelogioConfig.
        assertThat(new RelogioConfig().relogio().getZone()).isEqualTo(ZoneId.of("America/Sao_Paulo"));
    }

    // ---------- auxiliares ----------

    private void conferirSaldo(Long contaId, double saldoAtual, int foraDoSaldo) throws Exception {
        mockMvc.perform(get("/api/contas/{id}", contaId).header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.saldoAtual").value(saldoAtual))
                .andExpect(jsonPath("$.transacoesForaDoSaldo").value(foraDoSaldo));
    }

    private void conferirForaDoSaldo(Long transacaoId, boolean foraDoSaldo) throws Exception {
        mockMvc.perform(get("/api/transacoes/{id}", transacaoId).header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.foraDoSaldo").value(foraDoSaldo));
    }
}
