package com.gerenciador.financas.controller;

import com.gerenciador.financas.IntegracaoTestBase;
import com.jayway.jsonpath.JsonPath;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Transferência entre contas e cartão de crédito (item 21).
 *
 * Uma transferência é UMA transação (tipo TRANSFERENCIA): "conta" é a origem, "contaDestino" é o destino,
 * sem categoria. Ela tira da origem, põe no destino, não muda o saldo consolidado e não entra nos totais
 * de receitas e despesas do resumo.
 *
 * "Hoje" é 2026-06-15 (relógio da IntegracaoTestBase). As contas Banco e Poupança começam em 01/05.
 */
class TransferenciaIntegracaoTest extends IntegracaoTestBase {

    private static final LocalDate MAIO = LocalDate.of(2026, 5, 1);
    private static final LocalDate DIA_10 = LocalDate.of(2026, 6, 10);

    @Autowired
    private EntityManagerFactory entityManagerFactory;

    private String auth;
    private Long banco;
    private Long poupanca;
    private Long mercado;

    @BeforeEach
    void prepararContas() throws Exception {
        auth = registrarELogar("maria");
        banco = criarConta(auth, "Banco", "1000.00", MAIO);
        poupanca = criarConta(auth, "Poupança", "500.00", MAIO);
        mercado = criarCategoria(auth, "Mercado");
    }

    // ---------- 1 e 2: criar ----------

    @Test
    void transferenciaEUmaLinhaQueTiraDaOrigemEPoeNoDestino() throws Exception {
        mockMvc.perform(post("/api/transacoes")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transferenciaJson("200.00", DIA_10.toString(), banco, poupanca)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.tipo").value("TRANSFERENCIA"))
                .andExpect(jsonPath("$.valor").value(200.00))
                .andExpect(jsonPath("$.categoria").isEmpty())
                .andExpect(jsonPath("$.conta.id").value(banco))
                .andExpect(jsonPath("$.contaDestino.id").value(poupanca))
                .andExpect(jsonPath("$.contaDestino.nome").value("Poupança"))
                .andExpect(jsonPath("$.contaDestino.tipo").value("CORRENTE"))
                .andExpect(jsonPath("$.contaDestino.saldoAtual").doesNotExist())
                .andExpect(jsonPath("$.foraDoSaldo").value(false));

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM transacao", Integer.class)).isEqualTo(1);
        assertThat(saldo(banco)).isEqualByComparingTo("800.00");
        assertThat(saldo(poupanca)).isEqualByComparingTo("700.00");
    }

    @Test
    void receitaEDespesaContinuamSemContaDeDestino() throws Exception {
        Long id = lancar(auth, "DESPESA", "10.00", DIA_10, mercado, banco);

        mockMvc.perform(get("/api/transacoes/{id}", id).header("Authorization", auth))
                .andExpect(jsonPath("$.contaDestino").isEmpty())
                .andExpect(jsonPath("$.categoria.id").value(mercado));
    }

    @Test
    void saldoConsolidadoNaoMudaComATransferencia() throws Exception {
        BigDecimal antes = saldoConsolidado();

        transferir(auth, "200.00", DIA_10, banco, poupanca);

        assertThat(saldoConsolidado()).isEqualByComparingTo(antes).isEqualByComparingTo("1500.00");
    }

    // ---------- 3: regras de entrada ----------

    @Test
    void regrasDaTransferenciaNoPostRespondem400ENaoGravam() throws Exception {
        conferir400(post("/api/transacoes"), """
                        {"descricao": "Sem destino", "valor": 10, "data": "2026-06-10", "tipo": "TRANSFERENCIA", "contaId": %d}
                        """.formatted(banco),
                "Na transferência, a conta de destino (contaDestinoId) é obrigatória.");
        conferir400(post("/api/transacoes"), transferenciaJson("10.00", "2026-06-10", banco, banco),
                "A conta de destino deve ser diferente da conta de origem.");
        conferir400(post("/api/transacoes"), """
                        {"descricao": "Com categoria", "valor": 10, "data": "2026-06-10", "tipo": "TRANSFERENCIA",
                         "categoriaId": %d, "contaId": %d, "contaDestinoId": %d}
                        """.formatted(mercado, banco, poupanca),
                "A transferência não tem categoria: não envie categoriaId.");
        conferir400(post("/api/transacoes"), """
                        {"descricao": "Receita com destino", "valor": 10, "data": "2026-06-10", "tipo": "RECEITA",
                         "categoriaId": %d, "contaId": %d, "contaDestinoId": %d}
                        """.formatted(mercado, banco, poupanca),
                "Só a transferência tem conta de destino: não envie contaDestinoId em RECEITA.");

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM transacao", Integer.class)).isZero();
    }

    @Test
    void regrasDaTransferenciaNoPutRespondem400ENaoAlteram() throws Exception {
        Long id = transferir(auth, "200.00", DIA_10, banco, poupanca);

        conferir400(put("/api/transacoes/{id}", id), transferenciaJson("200.00", "2026-06-10", poupanca, poupanca),
                "A conta de destino deve ser diferente da conta de origem.");
        conferir400(put("/api/transacoes/{id}", id), """
                        {"descricao": "Despesa com destino", "valor": 10, "data": "2026-06-10", "tipo": "DESPESA",
                         "contaId": %d, "contaDestinoId": %d}
                        """.formatted(banco, poupanca),
                "Só a transferência tem conta de destino: não envie contaDestinoId em DESPESA.");

        mockMvc.perform(get("/api/transacoes/{id}", id).header("Authorization", auth))
                .andExpect(jsonPath("$.tipo").value("TRANSFERENCIA"))
                .andExpect(jsonPath("$.conta.id").value(banco))
                .andExpect(jsonPath("$.contaDestino.id").value(poupanca));
    }

    // ---------- 4 a 7: editar e excluir ----------

    @Test
    void putTrocandoODestinoAcertaOsSaldosDasTresContas() throws Exception {
        Long reserva = criarConta(auth, "Reserva", "0.00", MAIO);
        Long id = transferir(auth, "200.00", DIA_10, banco, poupanca);

        atualizar(id, transferenciaJson("200.00", DIA_10.toString(), banco, reserva))
                .andExpect(jsonPath("$.contaDestino.id").value(reserva));

        assertThat(saldo(banco)).isEqualByComparingTo("800.00");
        assertThat(saldo(poupanca)).isEqualByComparingTo("500.00");
        assertThat(saldo(reserva)).isEqualByComparingTo("200.00");
    }

    @Test
    void putTrocandoTransferenciaPorDespesaEDeVoltaAcertaOsSaldos() throws Exception {
        Long id = transferir(auth, "200.00", DIA_10, banco, poupanca);

        // Transferência → despesa: ganha categoria (a pedida) e perde o destino.
        atualizar(id, transacaoJson("Mercado", "200.00", DIA_10.toString(), "DESPESA", mercado, banco))
                .andExpect(jsonPath("$.tipo").value("DESPESA"))
                .andExpect(jsonPath("$.categoria.id").value(mercado))
                .andExpect(jsonPath("$.contaDestino").isEmpty());
        assertThat(saldo(banco)).isEqualByComparingTo("800.00");
        assertThat(saldo(poupanca)).isEqualByComparingTo("500.00");

        // Despesa → transferência: perde a categoria (null também no banco) e ganha o destino.
        atualizar(id, transferenciaJson("200.00", DIA_10.toString(), banco, poupanca))
                .andExpect(jsonPath("$.categoria").isEmpty())
                .andExpect(jsonPath("$.contaDestino.id").value(poupanca));
        assertThat(jdbcTemplate.queryForObject("SELECT categoria_id FROM transacao WHERE id = ?", Long.class, id)).isNull();
        assertThat(saldo(banco)).isEqualByComparingTo("800.00");
        assertThat(saldo(poupanca)).isEqualByComparingTo("700.00");
    }

    @Test
    void transferenciaQueViraReceitaSemCategoriaVaiParaASemCategoria() throws Exception {
        Long id = transferir(auth, "200.00", DIA_10, banco, poupanca);

        atualizar(id, transacaoJson("Era transferência", "200.00", DIA_10.toString(), "RECEITA", null, banco))
                .andExpect(jsonPath("$.categoria.nome").value("Sem categoria"));
    }

    @Test
    void excluirATransferenciaDevolveOsSaldos() throws Exception {
        Long id = transferir(auth, "200.00", DIA_10, banco, poupanca);

        mockMvc.perform(delete("/api/transacoes/{id}", id).header("Authorization", auth))
                .andExpect(status().isNoContent());

        assertThat(saldo(banco)).isEqualByComparingTo("1000.00");
        assertThat(saldo(poupanca)).isEqualByComparingTo("500.00");
    }

    @Test
    void contaQueEOrigemOuODestinoDeUmaTransferenciaNaoPodeSerExcluida() throws Exception {
        Long id = transferir(auth, "200.00", DIA_10, banco, poupanca);

        // A mensagem é a do ContaService (e não a genérica do 409 do banco): a regra foi conferida antes.
        for (Long conta : List.of(poupanca, banco)) {
            mockMvc.perform(delete("/api/contas/{id}", conta).header("Authorization", auth))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.message").value("A conta possui transações e não pode ser excluída."));
        }

        mockMvc.perform(delete("/api/transacoes/{id}", id).header("Authorization", auth))
                .andExpect(status().isNoContent());
        mockMvc.perform(delete("/api/contas/{id}", poupanca).header("Authorization", auth))
                .andExpect(status().isNoContent());
    }

    // ---------- 8: a data e o saldo inicial de cada conta ----------
    // "Antiga" começa em 01/05 e "Nova" em 01/06; a transferência de 20/05 é anterior só à Nova.

    @Test
    void transferenciaAnteriorAoSaldoInicialDoDestinoSoMexeNaOrigem() throws Exception {
        Long antiga = criarConta(auth, "Antiga", "1000.00", MAIO);
        Long nova = criarConta(auth, "Nova", "1000.00", LocalDate.of(2026, 6, 1));

        Long id = transferir(auth, "100.00", LocalDate.of(2026, 5, 20), antiga, nova);

        conferirForaDoSaldo(id, true);
        assertThat(saldo(antiga)).isEqualByComparingTo("900.00");
        assertThat(saldo(nova)).isEqualByComparingTo("1000.00");
        assertThat(foraDoSaldo(antiga)).isZero();
        assertThat(foraDoSaldo(nova)).isEqualTo(1);
    }

    @Test
    void transferenciaAnteriorAoSaldoInicialDaOrigemSoMexeNoDestino() throws Exception {
        Long antiga = criarConta(auth, "Antiga", "1000.00", MAIO);
        Long nova = criarConta(auth, "Nova", "1000.00", LocalDate.of(2026, 6, 1));

        Long id = transferir(auth, "100.00", LocalDate.of(2026, 5, 20), nova, antiga);

        conferirForaDoSaldo(id, true);
        assertThat(saldo(nova)).isEqualByComparingTo("1000.00");
        assertThat(saldo(antiga)).isEqualByComparingTo("1100.00");
        assertThat(foraDoSaldo(nova)).isEqualTo(1);
        assertThat(foraDoSaldo(antiga)).isZero();
    }

    @Test
    void transferenciaAnteriorAoSaldoInicialDasDuasContasNaoMexeEmNenhuma() throws Exception {
        Long antiga = criarConta(auth, "Antiga", "1000.00", MAIO);
        Long nova = criarConta(auth, "Nova", "1000.00", LocalDate.of(2026, 6, 1));

        Long id = transferir(auth, "100.00", LocalDate.of(2026, 4, 20), antiga, nova);

        conferirForaDoSaldo(id, true);
        assertThat(saldo(antiga)).isEqualByComparingTo("1000.00");
        assertThat(saldo(nova)).isEqualByComparingTo("1000.00");
        assertThat(foraDoSaldo(antiga)).isEqualTo(1);
        assertThat(foraDoSaldo(nova)).isEqualTo(1);
    }

    @Test
    void transferenciaFuturaFicaForaDoSaldoDasDuasSemSerSinalizada() throws Exception {
        Long id = transferir(auth, "100.00", LocalDate.of(2026, 6, 20), banco, poupanca);

        conferirForaDoSaldo(id, false);
        assertThat(saldo(banco)).isEqualByComparingTo("1000.00");
        assertThat(saldo(poupanca)).isEqualByComparingTo("500.00");
        assertThat(foraDoSaldo(banco)).isZero();
        assertThat(foraDoSaldo(poupanca)).isZero();
    }

    @Test
    void transferenciaNoDiaDoSaldoInicialEHojeEntramNasDuas() throws Exception {
        transferir(auth, "100.00", MAIO, banco, poupanca);
        transferir(auth, "30.00", HOJE, poupanca, banco);

        assertThat(saldo(banco)).isEqualByComparingTo("930.00");
        assertThat(saldo(poupanca)).isEqualByComparingTo("570.00");
    }

    // ---------- 9: resumo do mês ----------

    @Test
    void resumoDeixaATransferenciaForaDosTotaisEDasCategorias() throws Exception {
        Long salario = criarCategoria(auth, "Salário");
        lancar(auth, "RECEITA", "3000.00", LocalDate.of(2026, 6, 5), salario, banco);
        lancar(auth, "DESPESA", "100.00", LocalDate.of(2026, 6, 6), mercado, banco);
        transferir(auth, "500.00", DIA_10, banco, poupanca);

        conferirResumo("/api/resumo?mes=2026-06", "3000.00", "100.00", "2900.00", "4400.00");
        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(jsonPath("$.despesasPorCategoria", hasSize(1)))
                .andExpect(jsonPath("$.despesasPorCategoria[0].categoria.nome").value("Mercado"));

        // Por conta: a transferência também fica fora dos totais, mas entra no saldo das duas.
        conferirResumo("/api/resumo?mes=2026-06&contaId=" + banco, "3000.00", "100.00", "2900.00", "3400.00");
        conferirResumo("/api/resumo?mes=2026-06&contaId=" + poupanca, "0.00", "0.00", "0.00", "1000.00");
    }

    // ---------- 10: filtros ----------

    @Test
    void filtroPorContaTrazATransferenciaNasDuasContasEFiltroPorCategoriaNao() throws Exception {
        Long despesa = lancar(auth, "DESPESA", "10.00", LocalDate.of(2026, 6, 5), mercado, banco);
        Long naPoupanca = lancar(auth, "RECEITA", "5.00", LocalDate.of(2026, 6, 4), mercado, poupanca);
        Long transferencia = transferir(auth, "200.00", DIA_10, banco, poupanca);

        conferirIds("/api/transacoes?contaId=" + banco, transferencia, despesa);
        conferirIds("/api/transacoes?contaId=" + poupanca, transferencia, naPoupanca);
        conferirIds("/api/transacoes?categoriaId=" + mercado, despesa, naPoupanca);
        conferirIds("/api/transacoes?mes=2026-06&contaId=" + poupanca, transferencia, naPoupanca);
    }

    // ---------- 11: cartão de crédito ----------

    @Test
    void cartaoDeCreditoComprasEstornoEPagamentoDaFatura() throws Exception {
        // Saldo inicial negativo = a fatura em aberto (o que se deve ao cartão).
        Long cartao = criarConta(auth, "Cartão", "CARTAO_CREDITO", "-1500.00", LocalDate.of(2026, 6, 1));
        mockMvc.perform(get("/api/contas/{id}", cartao).header("Authorization", auth))
                .andExpect(jsonPath("$.tipo").value("CARTAO_CREDITO"))
                .andExpect(jsonPath("$.saldoInicial").value(-1500.00));
        Long lazer = criarCategoria(auth, "Lazer");

        // Compras: despesas no cartão, cada uma na sua categoria. A dívida cresce.
        lancar(auth, "DESPESA", "200.00", LocalDate.of(2026, 6, 5), mercado, cartao);
        lancar(auth, "DESPESA", "300.00", LocalDate.of(2026, 6, 8), lazer, cartao);
        assertThat(saldo(cartao)).isEqualByComparingTo("-2000.00");

        // Estorno: receita no cartão. A dívida diminui.
        lancar(auth, "RECEITA", "50.00", LocalDate.of(2026, 6, 9), mercado, cartao);
        assertThat(saldo(cartao)).isEqualByComparingTo("-1950.00");

        // Pagamento da fatura: transferência do banco para o cartão. O cartão zera.
        transferir(auth, "1950.00", DIA_10, banco, cartao);
        assertThat(saldo(cartao)).isEqualByComparingTo("0.00");
        assertThat(saldo(banco)).isEqualByComparingTo("-950.00");

        // No resumo, as compras contam uma vez só (no mês e na categoria da compra); o pagamento não é
        // uma segunda despesa. O estorno é uma receita.
        conferirResumo("/api/resumo?mes=2026-06", "50.00", "500.00", "-450.00", "-450.00");
        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(jsonPath("$.despesasPorCategoria[*].categoria.nome", contains("Lazer", "Mercado")))
                .andExpect(jsonPath("$.despesasPorCategoria[1].total").value(200.00));
        conferirResumo("/api/resumo?mes=2026-06&contaId=" + cartao, "50.00", "500.00", "-450.00", "0.00");
    }

    // ---------- Listagem sem N+1 ----------

    @Test
    void listagemBuscaAContaDeDestinoJuntoComAsTransacoes() throws Exception {
        transferir(auth, "1.00", DIA_10, banco, poupanca);
        long consultasComUma = consultasDaListagem(1);

        for (int i = 1; i <= 4; i++) {
            Long outra = criarConta(auth, "Conta " + i, "0.00", MAIO);
            transferir(auth, "1.00", DIA_10, banco, outra);
        }
        long consultasComCinco = consultasDaListagem(5);

        assertThat(consultasComCinco).isEqualTo(consultasComUma);
    }

    // ---------- 14: o banco também garante as regras (V9) ----------

    @Test
    void bancoRecusaTransacoesInconsistentesMesmoPorSqlDireto() {
        Long usuario = jdbcTemplate.queryForObject("SELECT id FROM usuarios WHERE username = 'maria'", Long.class);

        // Uma transferência certa é aceita (prova que as recusas abaixo são pelas regras, não pelo INSERT).
        inserir("TRANSFERENCIA", null, banco, poupanca, usuario);

        assertThatThrownBy(() -> inserir("TRANSFERENCIA", null, banco, null, usuario))       // sem destino
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("ck_transacao_transferencia");
        assertThatThrownBy(() -> inserir("TRANSFERENCIA", mercado, banco, poupanca, usuario)) // com categoria
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("ck_transacao_transferencia");
        assertThatThrownBy(() -> inserir("TRANSFERENCIA", null, banco, banco, usuario))       // destino = origem
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("ck_transacao_transferencia");
        assertThatThrownBy(() -> inserir("DESPESA", null, banco, null, usuario))              // despesa sem categoria
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("ck_transacao_transferencia");
        assertThatThrownBy(() -> inserir("RECEITA", mercado, banco, poupanca, usuario))       // receita com destino
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("ck_transacao_transferencia");
        assertThatThrownBy(() -> inserir("PIX", mercado, banco, null, usuario))               // tipo desconhecido
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("ck_transacao_tipo");

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM transacao", Integer.class)).isEqualTo(1);
    }

    @Test
    void chaveEstrangeiraDoDestinoERestrictENaoDeixaApagarAConta() throws Exception {
        // confdeltype 'r' = ON DELETE RESTRICT ('a' seria o NO ACTION padrão, sem nada escrito).
        String regra = jdbcTemplate.queryForObject(
                "SELECT confdeltype::text FROM pg_constraint WHERE conname = 'fk_transacao_conta_destino'", String.class);
        assertThat(regra).isEqualTo("r");

        transferir(auth, "10.00", DIA_10, banco, poupanca);
        assertThatThrownBy(() -> jdbcTemplate.update("DELETE FROM conta WHERE id = ?", poupanca))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("fk_transacao_conta_destino");
    }

    // ---------- auxiliares ----------

    private void inserir(String tipo, Long categoriaId, Long contaId, Long contaDestinoId, Long usuarioId) {
        jdbcTemplate.update("""
                INSERT INTO transacao (descricao, valor, data, tipo, categoria_id, conta_id, conta_destino_id, usuario_id)
                VALUES ('SQL direto', 10.00, DATE '2026-06-10', ?, ?, ?, ?, ?)
                """, tipo, categoriaId, contaId, contaDestinoId, usuarioId);
    }

    private org.springframework.test.web.servlet.ResultActions atualizar(Long id, String json) throws Exception {
        return mockMvc.perform(put("/api/transacoes/{id}", id)
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isOk());
    }

    private void conferir400(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder requisicao,
            String json, String mensagem) throws Exception {
        mockMvc.perform(requisicao.header("Authorization", auth).contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(mensagem));
    }

    private void conferirForaDoSaldo(Long transacaoId, boolean esperado) throws Exception {
        mockMvc.perform(get("/api/transacoes/{id}", transacaoId).header("Authorization", auth))
                .andExpect(jsonPath("$.foraDoSaldo").value(esperado));
        // A listagem monta a resposta do mesmo jeito: confere também por ela.
        mockMvc.perform(get("/api/transacoes").header("Authorization", auth))
                .andExpect(jsonPath("$[?(@.id == %d)].foraDoSaldo".formatted(transacaoId), contains(esperado)));
    }

    private void conferirResumo(String url, String receitas, String despesas, String resultado, String saldoAtual)
            throws Exception {
        String resumo = corpo(url);
        assertThat(decimal(resumo, "$.totalReceitas")).isEqualByComparingTo(receitas);
        assertThat(decimal(resumo, "$.totalDespesas")).isEqualByComparingTo(despesas);
        assertThat(decimal(resumo, "$.resultado")).isEqualByComparingTo(resultado);
        assertThat(decimal(resumo, "$.saldoAtual")).isEqualByComparingTo(saldoAtual);
    }

    private void conferirIds(String url, Long... esperados) throws Exception {
        List<Number> ids = JsonPath.read(corpo(url), "$[*].id");
        assertThat(ids).extracting(Number::longValue).containsExactly(esperados);
    }

    private BigDecimal saldo(Long contaId) throws Exception {
        return decimal(corpo("/api/contas/" + contaId), "$.saldoAtual");
    }

    private int foraDoSaldo(Long contaId) throws Exception {
        return JsonPath.read(corpo("/api/contas/" + contaId), "$.transacoesForaDoSaldo");
    }

    private BigDecimal saldoConsolidado() throws Exception {
        return decimal(corpo("/api/resumo"), "$.saldoAtual");
    }

    private long consultasDaListagem(int transacoesEsperadas) throws Exception {
        Statistics estatisticas = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        estatisticas.clear();
        mockMvc.perform(get("/api/transacoes").header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(transacoesEsperadas)));
        return estatisticas.getPrepareStatementCount();
    }

    private BigDecimal decimal(String json, String caminho) {
        return new BigDecimal(JsonPath.read(json, caminho).toString());
    }

    private String corpo(String url) throws Exception {
        return mockMvc.perform(get(url).header("Authorization", auth))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
    }
}
