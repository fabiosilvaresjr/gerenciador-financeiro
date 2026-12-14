package com.gerenciador.financas.controller;

import com.gerenciador.financas.IntegracaoTestBase;
import com.jayway.jsonpath.JsonPath;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Resumo do mês (item 17): GET /api/resumo?mes=AAAA-MM&contaId=.
 *
 * A Maria tem a Carteira do cadastro (saldo 0 a partir de HOJE = 15/06/2026) e o Nubank
 * (1000,00 a partir de 01/05/2026). Cada teste lança as transações de que precisa.
 * O isolamento entre usuários fica no IsolamentoIntegracaoTest.
 */
class ResumoMensalIntegracaoTest extends IntegracaoTestBase {

    private static final LocalDate JUNHO = LocalDate.of(2026, 6, 1);

    private String auth;
    private Long carteira;
    private Long nubank;
    private Long mercado;

    @Autowired
    private EntityManagerFactory entityManagerFactory;

    @BeforeEach
    void prepararContas() throws Exception {
        auth = registrarELogar("maria");
        carteira = carteira(auth);
        nubank = criarConta(auth, "Nubank", "1000.00", LocalDate.of(2026, 5, 1));
        mercado = criarCategoria(auth, "Mercado");
    }

    // ---------- Totais ----------

    @Test
    void mesVazioTemTotaisZeradosComDuasCasas() throws Exception {
        // 0.00 e não 0: o front mostra dinheiro sempre com 2 casas. O jsonPath compara números
        // (0 == 0.00), por isso a conferência é no texto do JSON.
        mockMvc.perform(get("/api/resumo?mes=2026-08").header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mes").value("2026-08"))
                .andExpect(jsonPath("$.contaId").doesNotExist())
                .andExpect(content().string(containsString("\"totalReceitas\":0.00")))
                .andExpect(content().string(containsString("\"totalDespesas\":0.00")))
                .andExpect(content().string(containsString("\"resultado\":0.00")))
                .andExpect(jsonPath("$.despesasPorCategoria", hasSize(0)))
                .andExpect(content().string(containsString("\"saldoAtual\":1000.00")));
    }

    @Test
    void somaReceitasEDespesasECalculaOResultado() throws Exception {
        Long moradia = criarCategoria(auth, "Moradia");
        lancar(auth, "RECEITA", "5000.00", JUNHO.plusDays(4), mercado, nubank);
        lancar(auth, "DESPESA", "1200.00", JUNHO.plusDays(9), moradia, nubank);
        lancar(auth, "DESPESA", "630.50", JUNHO.plusDays(11), mercado, carteira);

        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalReceitas").value(5000.00))
                .andExpect(jsonPath("$.totalDespesas").value(1830.50))
                .andExpect(jsonPath("$.resultado").value(3169.50));
    }

    @Test
    void resultadoPodeSerNegativo() throws Exception {
        lancar(auth, "RECEITA", "100.00", JUNHO, mercado, nubank);
        lancar(auth, "DESPESA", "250.00", JUNHO, mercado, nubank);

        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(jsonPath("$.resultado").value(-150.00));
    }

    @Test
    void mesIncluiOPrimeiroEOUltimoDiaENadaDeFora() throws Exception {
        // Valores 1, 2, 4 e 8: a soma mostra exatamente quais entraram (2 + 4 = 6).
        lancar(auth, "DESPESA", "1.00", LocalDate.of(2026, 5, 31), mercado, nubank);
        lancar(auth, "DESPESA", "2.00", LocalDate.of(2026, 6, 1), mercado, nubank);
        lancar(auth, "DESPESA", "4.00", LocalDate.of(2026, 6, 30), mercado, nubank);
        lancar(auth, "DESPESA", "8.00", LocalDate.of(2026, 7, 1), mercado, nubank);

        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(jsonPath("$.totalDespesas").value(6.00));
        // A consulta com contaId é outra (tem o filtro da conta): os limites também valem nela.
        mockMvc.perform(get("/api/resumo?mes=2026-06&contaId=" + nubank).header("Authorization", auth))
                .andExpect(jsonPath("$.totalDespesas").value(6.00));
    }

    @Test
    void centavosSomamSemErroDeArredondamento() throws Exception {
        lancar(auth, "DESPESA", "0.10", JUNHO, mercado, nubank);
        lancar(auth, "DESPESA", "0.20", JUNHO, mercado, carteira);

        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(content().string(containsString("\"totalDespesas\":0.30")));
    }

    @Test
    void transacaoFuturaDoMesEForaDoSaldoContamNosTotaisMasNaoNoSaldo() throws Exception {
        // Poupança começa em 10/06. Hoje é 15/06.
        Long poupanca = criarConta(auth, "Poupança", "0.00", LocalDate.of(2026, 6, 10));
        lancar(auth, "DESPESA", "10.00", LocalDate.of(2026, 6, 5), mercado, poupanca);  // fora do saldo
        lancar(auth, "DESPESA", "20.00", LocalDate.of(2026, 6, 20), mercado, poupanca); // futura
        lancar(auth, "DESPESA", "40.00", LocalDate.of(2026, 6, 12), mercado, poupanca); // normal

        // O mês teve as três despesas; o saldo de hoje só sente a normal.
        mockMvc.perform(get("/api/resumo?mes=2026-06&contaId=" + poupanca).header("Authorization", auth))
                .andExpect(jsonPath("$.totalDespesas").value(70.00))
                .andExpect(jsonPath("$.saldoAtual").value(-40.00));
    }

    @Test
    void totaisBatemComASomaDaListaDeTransacoesDoMes() throws Exception {
        // O resumo é a soma do que GET /api/transacoes?mes= mostra.
        Long lazer = criarCategoria(auth, "Lazer");
        lancar(auth, "RECEITA", "3000.00", LocalDate.of(2026, 6, 5), mercado, nubank);
        lancar(auth, "RECEITA", "150.25", LocalDate.of(2026, 6, 28), lazer, carteira);
        lancar(auth, "DESPESA", "89.90", LocalDate.of(2026, 6, 1), lazer, nubank);
        lancar(auth, "DESPESA", "412.35", LocalDate.of(2026, 6, 30), mercado, carteira);
        lancar(auth, "DESPESA", "999.00", LocalDate.of(2026, 7, 1), mercado, carteira); // outro mês

        List<Map<String, Object>> lista = JsonPath.read(corpo("/api/transacoes?mes=2026-06"), "$");
        BigDecimal receitas = somarDaLista(lista, "RECEITA");
        BigDecimal despesas = somarDaLista(lista, "DESPESA");

        String resumo = corpo("/api/resumo?mes=2026-06");
        assertThat(new BigDecimal(JsonPath.read(resumo, "$.totalReceitas").toString())).isEqualByComparingTo(receitas);
        assertThat(new BigDecimal(JsonPath.read(resumo, "$.totalDespesas").toString())).isEqualByComparingTo(despesas);
        assertThat(receitas).isEqualByComparingTo("3150.25");
        assertThat(despesas).isEqualByComparingTo("502.25");
    }

    // ---------- Despesas por categoria ----------

    @Test
    void despesasAgrupadasPorCategoriaDaMaiorParaAMenor() throws Exception {
        Long moradia = criarCategoria(auth, "Moradia");
        Long lazer = criarCategoria(auth, "Lazer");
        Long salario = criarCategoria(auth, "Salário do mês");
        lancar(auth, "DESPESA", "100.00", JUNHO, mercado, nubank);
        lancar(auth, "DESPESA", "50.00", JUNHO.plusDays(3), mercado, carteira); // Mercado: 150 em 2 contas
        lancar(auth, "DESPESA", "30.00", JUNHO, lazer, nubank);
        lancar(auth, "DESPESA", "1200.00", JUNHO, moradia, nubank);
        lancar(auth, "RECEITA", "5000.00", JUNHO, salario, nubank);  // receita: fica fora da lista
        lancar(auth, "RECEITA", "20.00", JUNHO, lazer, nubank);      // receita no Lazer não soma na despesa dele

        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(jsonPath("$.despesasPorCategoria[*].categoria.nome", contains("Moradia", "Mercado", "Lazer")))
                .andExpect(jsonPath("$.despesasPorCategoria[*].total", contains(1200.0, 150.0, 30.0)))
                .andExpect(jsonPath("$.despesasPorCategoria[0].categoria.id").value(moradia))
                .andExpect(content().string(containsString("\"total\":150.00")));
    }

    @Test
    void empateNoTotalOrdenaPeloNomeComoEmPortugues() throws Exception {
        // Mesmo total: "Água" < "Alimentação" < "Escola". Comparando os códigos das letras (String
        // direto, ou o banco com collation "C"), "Água" iria para o fim. As categorias são criadas
        // fora de ordem para a ordem de criação não acertar por acaso.
        Long escola = criarCategoria(auth, "Escola");
        Long alimentacao = idDaCategoriaPadrao("Alimentação");
        Long agua = criarCategoria(auth, "Água");
        for (Long categoria : List.of(escola, alimentacao, agua)) {
            lancar(auth, "DESPESA", "100.00", JUNHO, categoria, nubank);
        }

        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(jsonPath("$.despesasPorCategoria[*].categoria.nome", contains("Água", "Alimentação", "Escola")));
    }

    @Test
    void categoriaArquivadaESemCategoriaAparecem() throws Exception {
        Long lazer = criarCategoria(auth, "Lazer");
        lancar(auth, "DESPESA", "30.00", JUNHO, lazer, nubank);
        lancar(auth, "DESPESA", "10.00", JUNHO, null, nubank); // vai para a "Sem categoria"
        mockMvc.perform(patch("/api/categorias/{id}/arquivar", lazer).header("Authorization", auth))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(jsonPath("$.despesasPorCategoria[*].categoria.nome", contains("Lazer", "Sem categoria")));
    }

    // ---------- Percentual de cada categoria (item 15) ----------

    @Test
    void percentualEAParteDeCadaCategoriaNoTotalDeDespesas() throws Exception {
        // Três categorias iguais: 33,3% cada (a soma dá 99,9 por causa do arredondamento).
        // A receita do mês não pode entrar na conta (sobre as receitas daria outro número).
        Long lazer = criarCategoria(auth, "Lazer");
        Long escola = criarCategoria(auth, "Escola");
        lancar(auth, "DESPESA", "10.00", JUNHO, mercado, nubank);
        lancar(auth, "DESPESA", "10.00", JUNHO, lazer, nubank);
        lancar(auth, "DESPESA", "10.00", JUNHO, escola, carteira);
        lancar(auth, "RECEITA", "60.00", JUNHO, mercado, nubank);

        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(jsonPath("$.despesasPorCategoria[*].percentual", contains(33.3, 33.3, 33.3)))
                .andExpect(content().string(containsString("\"percentual\":33.3")));
    }

    @Test
    void percentualArredondaMeioParaCimaComUmaCasa() throws Exception {
        // 1/16 = 6,25% → 6,3 (HALF_UP; HALF_EVEN e DOWN dariam 6,2); 15/16 = 93,75% → 93,8 (DOWN: 93,7).
        Long lazer = criarCategoria(auth, "Lazer");
        lancar(auth, "DESPESA", "1500.00", JUNHO, mercado, nubank);
        lancar(auth, "DESPESA", "100.00", JUNHO, lazer, nubank);

        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(jsonPath("$.despesasPorCategoria[*].categoria.nome", contains("Mercado", "Lazer")))
                .andExpect(jsonPath("$.despesasPorCategoria[*].percentual", contains(93.8, 6.3)));
    }

    @Test
    void categoriaMuitoPequenaFicaComZeroPorCentoMasAparece() throws Exception {
        // 0,01 em 1.000,01 = 0,001% → 0.0 (com 1 casa); a categoria continua na lista, com o valor.
        Long cafe = criarCategoria(auth, "Café");
        lancar(auth, "DESPESA", "1000.00", JUNHO, mercado, nubank);
        lancar(auth, "DESPESA", "0.01", JUNHO, cafe, nubank);

        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(jsonPath("$.despesasPorCategoria[*].categoria.nome", contains("Mercado", "Café")))
                .andExpect(jsonPath("$.despesasPorCategoria[*].percentual", contains(100.0, 0.0)))
                .andExpect(content().string(containsString("\"total\":0.01,\"percentual\":0.0}")));
    }

    @Test
    void percentualComUmaCategoriaSoECemESemDespesaNaoHaLista() throws Exception {
        lancar(auth, "RECEITA", "500.00", JUNHO, mercado, nubank);
        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.despesasPorCategoria", hasSize(0)));

        lancar(auth, "DESPESA", "12.34", JUNHO, mercado, nubank);
        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(content().string(containsString("\"percentual\":100.0")));
    }

    @Test
    void comContaIdOPercentualESobreAsDespesasDaquelaConta() throws Exception {
        // Nubank: Mercado 30 + Lazer 10 → 75% e 25%. Somando a Carteira (Lazer 60), seria 30% e 70%.
        Long lazer = criarCategoria(auth, "Lazer");
        lancar(auth, "DESPESA", "30.00", JUNHO, mercado, nubank);
        lancar(auth, "DESPESA", "10.00", JUNHO, lazer, nubank);
        lancar(auth, "DESPESA", "60.00", JUNHO, lazer, carteira);

        mockMvc.perform(get("/api/resumo?mes=2026-06&contaId=" + nubank).header("Authorization", auth))
                .andExpect(jsonPath("$.despesasPorCategoria[*].categoria.nome", contains("Mercado", "Lazer")))
                .andExpect(jsonPath("$.despesasPorCategoria[*].percentual", contains(75.0, 25.0)));
        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(jsonPath("$.despesasPorCategoria[*].categoria.nome", contains("Lazer", "Mercado")))
                .andExpect(jsonPath("$.despesasPorCategoria[*].percentual", contains(70.0, 30.0)));
    }

    // ---------- Saldo ----------

    @Test
    void saldoAtualESomaDosSaldosDeTodasAsContas() throws Exception {
        criarConta(auth, "Cheque", "-200.00", LocalDate.of(2026, 6, 1));
        lancar(auth, "RECEITA", "70.00", HOJE, mercado, carteira);  // Carteira: 70
        lancar(auth, "DESPESA", "30.00", HOJE, mercado, nubank);    // Nubank: 970
                                                                    // Cheque: −200
        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(jsonPath("$.saldoAtual").value(840.00));

        // E bate com a soma do que GET /api/contas mostra.
        List<Number> saldos = JsonPath.read(corpo("/api/contas"), "$[*].saldoAtual");
        double soma = saldos.stream().mapToDouble(Number::doubleValue).sum();
        assertThat(soma).isEqualTo(840.00);
    }

    @Test
    void comContaIdTudoNaRespostaESoDaquelaConta() throws Exception {
        Long lazer = criarCategoria(auth, "Lazer");
        lancar(auth, "RECEITA", "500.00", HOJE, mercado, nubank);
        lancar(auth, "DESPESA", "100.00", HOJE, mercado, nubank);
        lancar(auth, "RECEITA", "70.00", HOJE, lazer, carteira);
        lancar(auth, "DESPESA", "40.00", HOJE, lazer, carteira);

        mockMvc.perform(get("/api/resumo?mes=2026-06&contaId=" + nubank).header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.contaId").value(nubank))
                .andExpect(jsonPath("$.totalReceitas").value(500.00))
                .andExpect(jsonPath("$.totalDespesas").value(100.00))
                .andExpect(jsonPath("$.resultado").value(400.00))
                .andExpect(jsonPath("$.despesasPorCategoria[*].categoria.nome", contains("Mercado")))
                .andExpect(jsonPath("$.saldoAtual").value(1400.00)); // só o Nubank (a Carteira tem 30)
    }

    // ---------- Mês padrão (relógio) ----------

    @Test
    void semMesUsaOMesAtual() throws Exception {
        lancar(auth, "DESPESA", "10.00", HOJE, mercado, nubank);                    // junho
        lancar(auth, "DESPESA", "99.00", LocalDate.of(2026, 7, 1), mercado, nubank); // julho

        mockMvc.perform(get("/api/resumo").header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mes").value("2026-06"))
                .andExpect(jsonPath("$.totalDespesas").value(10.00));
    }

    @Test
    void mesAtualEODeBrasiliaENaoODeUtc() throws Exception {
        // 01:00 UTC de 01/07 = 22:00 de 30/06 em Brasília: para o usuário ainda é junho.
        RELOGIO.ajustar(Instant.parse("2026-07-01T01:00:00Z"));

        mockMvc.perform(get("/api/resumo").header("Authorization", auth))
                .andExpect(jsonPath("$.mes").value("2026-06"));
    }

    // ---------- Erros ----------

    @Test
    void mesForaDoFormatoResponde400() throws Exception {
        for (String mes : List.of("2026-13", "dez")) {
            mockMvc.perform(get("/api/resumo").param("mes", mes).header("Authorization", auth))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.message")
                            .value("Valor inválido para o parâmetro 'mes' (use o formato AAAA-MM, ex.: 2026-12)."))
                    .andExpect(jsonPath("$.path").value("/api/resumo"));
        }
    }

    @Test
    void contaInexistenteResponde404() throws Exception {
        mockMvc.perform(get("/api/resumo?contaId=999999").header("Authorization", auth))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Conta não encontrada com o ID: 999999"));
    }

    // ---------- Desempenho ----------

    @Test
    void numeroDeConsultasNaoCresceComTransacoesNemCategorias() throws Exception {
        // As contas ficam fixas (Carteira e Nubank): o saldo faz uma consulta por conta, por desenho.
        // Transações e categorias variam: o agrupamento continua sendo uma consulta só.
        lancar(auth, "DESPESA", "10.00", JUNHO, mercado, nubank);
        long consultasComUma = consultasDoResumo();

        for (int i = 1; i <= 5; i++) {
            Long categoria = criarCategoria(auth, "Categoria " + i);
            lancar(auth, "DESPESA", "10.00", JUNHO.plusDays(i), categoria, nubank);
            lancar(auth, "RECEITA", "10.00", JUNHO.plusDays(i), categoria, carteira);
        }
        long consultasComOnze = consultasDoResumo();

        assertThat(consultasComOnze).isEqualTo(consultasComUma);
    }

    // ---------- auxiliares ----------

    private long consultasDoResumo() throws Exception {
        Statistics estatisticas = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        estatisticas.clear();
        mockMvc.perform(get("/api/resumo?mes=2026-06").header("Authorization", auth))
                .andExpect(status().isOk());
        return estatisticas.getPrepareStatementCount();
    }

    private String corpo(String url) throws Exception {
        MvcResult resultado = mockMvc.perform(get(url).header("Authorization", auth).accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andReturn();
        return resultado.getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    private BigDecimal somarDaLista(List<Map<String, Object>> transacoes, String tipo) {
        return transacoes.stream()
                .filter(t -> tipo.equals(t.get("tipo")))
                .map(t -> new BigDecimal(t.get("valor").toString()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private Long idDaCategoriaPadrao(String nome) {
        // Só a Maria existe neste teste, então o nome basta.
        return jdbcTemplate.queryForObject("SELECT id FROM categoria WHERE nome = ?", Long.class, nome);
    }
}
