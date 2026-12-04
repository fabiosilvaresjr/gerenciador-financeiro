package com.gerenciador.financas.controller;

import com.gerenciador.financas.IntegracaoTestBase;
import com.jayway.jsonpath.JsonPath;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Filtros da listagem de transações (item 12): ?mes=, ?de=&ate=, ?categoriaId=, ?contaId=.
 *
 * A Maria tem 2 contas (Carteira e Nubank), 2 categorias (Mercado e Lazer) e 5 transações, que
 * pegam as bordas de junho de 2026:
 *
 *   31/05 Mercado Carteira  |  01/06 Mercado Nubank  |  15/06 Lazer Carteira
 *   30/06 Lazer Nubank      |  01/07 Mercado Carteira
 *
 * As listas são conferidas pelos IDs e NA ORDEM (mais recentes primeiro), então todo teste também
 * confere a ordenação. O isolamento entre usuários fica no IsolamentoIntegracaoTest.
 */
class FiltroTransacaoIntegracaoTest extends IntegracaoTestBase {

    private String auth;
    private Long mercado;
    private Long lazer;
    private Long carteira;
    private Long nubank;

    private Long dia31DeMaio;
    private Long dia1DeJunho;
    private Long dia15DeJunho;
    private Long dia30DeJunho;
    private Long dia1DeJulho;

    @Autowired
    private EntityManagerFactory entityManagerFactory;

    @BeforeEach
    void prepararTransacoesEmVoltaDeJunho() throws Exception {
        auth = registrarELogar("maria");
        mercado = criarCategoria(auth, "Mercado");
        lazer = criarCategoria(auth, "Lazer");
        carteira = carteira(auth);
        nubank = criarConta(auth, "Nubank", "0.00", LocalDate.of(2026, 5, 1));

        dia31DeMaio = lancar(auth, "DESPESA", "10.00", LocalDate.of(2026, 5, 31), mercado, carteira);
        dia1DeJunho = lancar(auth, "DESPESA", "20.00", LocalDate.of(2026, 6, 1), mercado, nubank);
        dia15DeJunho = lancar(auth, "DESPESA", "30.00", LocalDate.of(2026, 6, 15), lazer, carteira);
        dia30DeJunho = lancar(auth, "RECEITA", "40.00", LocalDate.of(2026, 6, 30), lazer, nubank);
        dia1DeJulho = lancar(auth, "DESPESA", "50.00", LocalDate.of(2026, 7, 1), mercado, carteira);
    }

    // ---------- Sem filtro ----------

    @Test
    void semFiltroListaTodasMaisRecentesPrimeiro() throws Exception {
        conferirLista("", dia1DeJulho, dia30DeJunho, dia15DeJunho, dia1DeJunho, dia31DeMaio);
    }

    // ---------- Mês ----------

    @Test
    void mesIncluiOPrimeiroEOUltimoDiaENadaDeFora() throws Exception {
        // 01/06 e 30/06 entram; 31/05 e 01/07, um dia para fora de cada lado, não.
        conferirLista("mes=2026-06", dia30DeJunho, dia15DeJunho, dia1DeJunho);
    }

    @Test
    void fevereiroTerminaNoDia28OuNoDia29NoAnoBissexto() throws Exception {
        Long dia28 = lancar(auth, "DESPESA", "1.00", LocalDate.of(2026, 2, 28), mercado, carteira);
        lancar(auth, "DESPESA", "1.00", LocalDate.of(2026, 3, 1), mercado, carteira);
        Long dia29Bissexto = lancar(auth, "DESPESA", "1.00", LocalDate.of(2028, 2, 29), mercado, carteira);
        lancar(auth, "DESPESA", "1.00", LocalDate.of(2028, 3, 1), mercado, carteira);

        conferirLista("mes=2026-02", dia28);
        conferirLista("mes=2028-02", dia29Bissexto);
    }

    @Test
    void mesSemTransacoesDevolveListaVazia() throws Exception {
        conferirLista("mes=2026-08");
    }

    // ---------- Intervalo de/ate ----------

    @Test
    void intervaloIncluiAsDuasPontas() throws Exception {
        // "de" é o dia 01/06 e "ate" é o dia 15/06: as duas transações das pontas entram.
        conferirLista("de=2026-06-01&ate=2026-06-15", dia15DeJunho, dia1DeJunho);
    }

    @Test
    void soDeTrazDaliEmDiante() throws Exception {
        conferirLista("de=2026-06-30", dia1DeJulho, dia30DeJunho);
    }

    @Test
    void soAteTrazAteAli() throws Exception {
        conferirLista("ate=2026-06-01", dia1DeJunho, dia31DeMaio);
    }

    @Test
    void intervaloDeUmDiaSo() throws Exception {
        conferirLista("de=2026-06-15&ate=2026-06-15", dia15DeJunho);
    }

    // ---------- Categoria e conta ----------

    @Test
    void filtraPorCategoria() throws Exception {
        conferirLista("categoriaId=" + lazer, dia30DeJunho, dia15DeJunho);
    }

    @Test
    void filtraPorConta() throws Exception {
        conferirLista("contaId=" + nubank, dia30DeJunho, dia1DeJunho);
    }

    @Test
    void filtrosSeSomamEDevolvemSoAInterseccao() throws Exception {
        // Junho + Mercado + Nubank: só a de 01/06. (A de 01/07 é Mercado, mas de julho e da Carteira.)
        conferirLista("mes=2026-06&categoriaId=" + mercado + "&contaId=" + nubank, dia1DeJunho);
        // Junho + Lazer + Carteira: só a de 15/06.
        conferirLista("mes=2026-06&categoriaId=" + lazer + "&contaId=" + carteira, dia15DeJunho);
        // Intervalo + categoria.
        conferirLista("de=2026-05-31&ate=2026-06-30&categoriaId=" + mercado, dia1DeJunho, dia31DeMaio);
    }

    @Test
    void categoriaArquivadaPodeSerFiltrada() throws Exception {
        // Arquivar impede lançar transação nova na categoria, mas o histórico continua consultável.
        mockMvc.perform(patch("/api/categorias/{id}/arquivar", lazer).header("Authorization", auth))
                .andExpect(status().isOk());

        conferirLista("categoriaId=" + lazer, dia30DeJunho, dia15DeJunho);
    }

    @Test
    void semCategoriaPodeSerFiltrada() throws Exception {
        // Útil para o front mostrar "o que falta classificar".
        Long semCategoria = lancar(auth, "DESPESA", "5.00", LocalDate.of(2026, 6, 20), null, carteira);
        Long idDaSemCategoria = jdbcTemplate.queryForObject("SELECT id FROM categoria WHERE sem_categoria", Long.class);

        conferirLista("categoriaId=" + idDaSemCategoria, semCategoria);
    }

    // ---------- Ordenação ----------

    @Test
    void noMesmoDiaALancadaPorUltimoAparecePrimeiro() throws Exception {
        // As três ficam em 15/06; o desempate é pelo id, do maior (a mais nova) para o menor.
        //
        // Sem o desempate, o banco devolve as do mesmo dia na ordem em que as linhas estão gravadas
        // (ou na inversa), que costuma coincidir com a dos ids e esconderia o erro. Por isso as duas
        // novas nascem em outro dia e são movidas para 15/06 na ordem contrária: o UPDATE regrava a
        // linha, e a ordem de gravação deixa de bater com a dos ids.
        Long segunda = lancar(auth, "DESPESA", "1.00", LocalDate.of(2026, 6, 20), mercado, carteira);
        Long terceira = lancar(auth, "DESPESA", "1.00", LocalDate.of(2026, 6, 20), mercado, carteira);
        moverParaODia(terceira, LocalDate.of(2026, 6, 15));
        moverParaODia(segunda, LocalDate.of(2026, 6, 15));

        conferirLista("de=2026-06-15&ate=2026-06-15", terceira, segunda, dia15DeJunho);
    }

    // ---------- Parâmetros inválidos → 400 no formato padrão ----------

    @ParameterizedTest
    @CsvSource({
            "mes, 2026-13",
            "mes, dez",
            "mes, 2026-6-01",
            "de, ontem",
            "ate, 2026-02-30",
            "categoriaId, abc",
            "contaId, 1.5"
    })
    void parametroForaDoFormatoResponde400(String parametro, String valor) throws Exception {
        mockMvc.perform(get("/api/transacoes").param(parametro, valor).header("Authorization", auth))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.message", containsString("'" + parametro + "'")))
                .andExpect(jsonPath("$.path").value("/api/transacoes"));
    }

    @Test
    void mensagemDoMesInvalidoMostraOFormatoEsperado() throws Exception {
        mockMvc.perform(get("/api/transacoes?mes=2026-13").header("Authorization", auth))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message")
                        .value("Valor inválido para o parâmetro 'mes' (use o formato AAAA-MM, ex.: 2026-12)."));
    }

    @Test
    void mesJuntoComIntervaloResponde400() throws Exception {
        mockMvc.perform(get("/api/transacoes?mes=2026-06&de=2026-06-01").header("Authorization", auth))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Use o filtro 'mes' ou o intervalo 'de'/'ate', não os dois juntos."));

        mockMvc.perform(get("/api/transacoes?mes=2026-06&ate=2026-06-30").header("Authorization", auth))
                .andExpect(status().isBadRequest());
    }

    @Test
    void deDepoisDeAteResponde400() throws Exception {
        mockMvc.perform(get("/api/transacoes?de=2026-06-16&ate=2026-06-15").header("Authorization", auth))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("A data 'de' não pode ser depois da data 'ate'."));
    }

    // ---------- Categoria ou conta inexistente → 404 ----------

    @Test
    void categoriaInexistenteResponde404() throws Exception {
        mockMvc.perform(get("/api/transacoes?categoriaId=999999").header("Authorization", auth))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Categoria não encontrada com o ID: 999999"));
    }

    @Test
    void contaInexistenteResponde404() throws Exception {
        mockMvc.perform(get("/api/transacoes?contaId=999999").header("Authorization", auth))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Conta não encontrada com o ID: 999999"));
    }

    // ---------- N+1 ----------

    @Test
    void listagemComFiltroBuscaCategoriaEContaJuntoComAsTransacoes() throws Exception {
        // O findAll com filtros tem o mesmo @EntityGraph: o número de consultas não cresce com a lista.
        long consultasComTres = consultasDaListagem("mes=2026-06", 3);

        for (int i = 1; i <= 4; i++) {
            Long outraCategoria = criarCategoria(auth, "Categoria " + i);
            Long outraConta = criarConta(auth, "Conta " + i, "0.00", HOJE);
            lancar(auth, "DESPESA", "10.00", LocalDate.of(2026, 6, 10), outraCategoria, outraConta);
        }
        long consultasComSete = consultasDaListagem("mes=2026-06", 7);

        assertThat(consultasComSete).isEqualTo(consultasComTres);
    }

    // ---------- auxiliares ----------

    /** Faz o GET com os parâmetros e confere os IDs devolvidos, na ordem. */
    private void conferirLista(String parametros, Long... idsEsperados) throws Exception {
        MvcResult resultado = mockMvc.perform(get("/api/transacoes?" + parametros).header("Authorization", auth))
                .andExpect(status().isOk())
                .andReturn();
        List<Number> ids = JsonPath.read(resultado.getResponse().getContentAsString(StandardCharsets.UTF_8), "$[*].id");

        assertThat(ids).extracting(Number::longValue).containsExactly(idsEsperados);
    }

    private void moverParaODia(Long transacaoId, LocalDate dia) throws Exception {
        mockMvc.perform(put("/api/transacoes/{id}", transacaoId)
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transacaoJson("Lançamento", "1.00", dia.toString(), "DESPESA", mercado, carteira)))
                .andExpect(status().isOk());
    }

    // Quantas consultas SQL a listagem fez (inclui as do filtro JWT, que são sempre as mesmas).
    private long consultasDaListagem(String parametros, int transacoesEsperadas) throws Exception {
        Statistics estatisticas = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        estatisticas.clear();
        mockMvc.perform(get("/api/transacoes?" + parametros).header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(transacoesEsperadas)));
        return estatisticas.getPrepareStatementCount();
    }
}
