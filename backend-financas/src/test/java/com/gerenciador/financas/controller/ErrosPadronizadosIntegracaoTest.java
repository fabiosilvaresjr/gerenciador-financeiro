package com.gerenciador.financas.controller;

import com.gerenciador.financas.IntegracaoTestBase;
import com.gerenciador.financas.service.CategoriaService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mockito;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Erros padronizados (item 18): todo erro responde no mesmo JSON
 * { timestamp, status, error, message, path } (+ "campos" nos 400 de dados), e nenhuma mensagem
 * interna (Jackson, banco, exceção Java) vaza para o corpo.
 *
 * O 409 do banco e o 500 não dá para provocar de forma previsível pela API, então o CategoriaService
 * é um "espião" que alguns testes mandam falhar. O espião é declarado igual ao do
 * CategoriasPadraoIntegracaoTest: assim o Spring reaproveita aquele contexto em vez de subir outro.
 * O Mockito o reinicia depois de cada teste (conferido no @BeforeEach).
 */
@ExtendWith(OutputCaptureExtension.class)
class ErrosPadronizadosIntegracaoTest extends IntegracaoTestBase {

    @MockitoSpyBean
    private CategoriaService categoriaService;

    private String auth;

    @BeforeEach
    void prepararUsuario() throws Exception {
        // Se a configuração de falha de um teste vazasse para o próximo, esta lista não estaria vazia.
        assertThat(Mockito.mockingDetails(categoriaService).getStubbings()).isEmpty();
        auth = registrarELogar("maria");
    }

    // ---------- 400: corpo ilegível ----------

    @Test
    void jsonMalformadoResponde400SemCampos() throws Exception {
        conferirFormato(mockMvc.perform(post("/api/categorias").header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nome\":")), 400, "/api/categorias")
                .andExpect(jsonPath("$.message").value("Corpo da requisição ausente ou com JSON inválido."))
                .andExpect(jsonPath("$.campos").doesNotExist());
    }

    @Test
    void corpoAusenteResponde400() throws Exception {
        conferirFormato(mockMvc.perform(post("/api/categorias").header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)), 400, "/api/categorias")
                .andExpect(jsonPath("$.message").value("Corpo da requisição ausente ou com JSON inválido."));
    }

    @Test
    void enumInvalidoResponde400ComOCampoEOsValoresAceitos() throws Exception {
        conferirFormato(criarTransacaoCom("\"tipo\": \"XPTO\""), 400, "/api/transacoes")
                .andExpect(jsonPath("$.message").value("Dados inválidos"))
                .andExpect(jsonPath("$.campos", hasSize(1)))
                .andExpect(jsonPath("$.campos[0].campo").value("tipo"))
                .andExpect(jsonPath("$.campos[0].mensagem").value("Valor inválido. Aceitos: RECEITA, DESPESA, TRANSFERENCIA."))
                .andExpect(content().string(not(containsString("com.gerenciador"))))
                .andExpect(content().string(not(containsString("TipoTransacao"))))
                .andExpect(content().string(not(containsString("jackson"))));
    }

    @Test
    void dataInvalidaNoCorpoResponde400ComOCampo() throws Exception {
        conferirFormato(criarTransacaoCom("\"data\": \"2026-02-30\""), 400, "/api/transacoes")
                .andExpect(jsonPath("$.campos[0].campo").value("data"))
                .andExpect(jsonPath("$.campos[0].mensagem").value("Data inválida. Use o formato AAAA-MM-DD (ex.: 2026-12-31)."));
    }

    @Test
    void textoNumCampoNumericoResponde400ComOCampo() throws Exception {
        conferirFormato(criarTransacaoCom("\"valor\": \"abc\""), 400, "/api/transacoes")
                .andExpect(jsonPath("$.campos[0].campo").value("valor"))
                .andExpect(jsonPath("$.campos[0].mensagem").value("Número inválido."));
    }

    @Test
    void objetoNoLugarDeTextoResponde400ComOCampo() throws Exception {
        conferirFormato(criarTransacaoCom("\"descricao\": {\"texto\": \"x\"}"), 400, "/api/transacoes")
                .andExpect(jsonPath("$.campos[0].campo").value("descricao"))
                .andExpect(jsonPath("$.campos[0].mensagem").value("Valor em formato inválido."));
    }

    @Test
    void idMaiorQueOLimiteDoLongResponde400ComOCampo() throws Exception {
        conferirFormato(criarTransacaoCom("\"contaId\": 99999999999999999999"), 400, "/api/transacoes")
                .andExpect(jsonPath("$.campos[0].campo").value("contaId"))
                .andExpect(jsonPath("$.campos[0].mensagem").value("Número fora do limite permitido."));
    }

    // ---------- Exceções do Spring MVC: mantêm o status, no nosso formato ----------

    @Test
    void rotaInexistenteResponde404NoNossoFormato() throws Exception {
        conferirFormato(mockMvc.perform(get("/api/nao-existe").header("Authorization", auth)), 404, "/api/nao-existe")
                .andExpect(jsonPath("$.message").value("Recurso não encontrado."));
    }

    @Test
    void metodoNaoPermitidoResponde405() throws Exception {
        conferirFormato(mockMvc.perform(delete("/api/contas").header("Authorization", auth)), 405, "/api/contas")
                .andExpect(jsonPath("$.message").value("Método HTTP não permitido neste caminho."));
    }

    @Test
    void contentTypeNaoSuportadoResponde415() throws Exception {
        conferirFormato(mockMvc.perform(post("/api/categorias").header("Authorization", auth)
                        .contentType(MediaType.TEXT_PLAIN).content("Mercado")), 415, "/api/categorias")
                .andExpect(jsonPath("$.message").value("Content-Type não suportado. Use application/json."));
    }

    @Test
    void pedirRespostaQueNaoEJsonResponde406SemCorpo() throws Exception {
        // O cliente só aceita XML: nem o nosso corpo de erro (JSON) pode ser enviado, então o 406 sai
        // sem corpo. O que importa é não virar 500.
        mockMvc.perform(get("/api/categorias").header("Authorization", auth).accept(MediaType.APPLICATION_XML))
                .andExpect(status().isNotAcceptable())
                .andExpect(content().string(""));
    }

    @Test
    void parametroObrigatorioAusenteResponde400EmPortugues() throws Exception {
        // Rota só de teste (RotaDeTesteController). A mensagem padrão do Spring citaria o tipo Java do
        // parâmetro ("Required request parameter 'nome' for method parameter type String...").
        String caminho = "/api/teste-de-erros/parametro-obrigatorio";
        conferirFormato(mockMvc.perform(get(caminho).header("Authorization", auth)), 400, caminho)
                .andExpect(jsonPath("$.message").value("Parâmetro obrigatório ausente: 'nome'."))
                .andExpect(content().string(not(containsString("String"))))
                .andExpect(content().string(not(containsString("Required"))));
    }

    // ---------- 409 e 500 (com o espião) ----------

    @Test
    void restricaoDoBancoResponde409SemONomeDaRestricao(CapturedOutput log) throws Exception {
        doThrow(new DataIntegrityViolationException("could not execute statement",
                new RuntimeException("ERROR: insert or update on table \"transacao\" violates foreign key constraint \"fk_transacao_categoria\"")))
                .when(categoriaService).listar(anyLong(), anyBoolean());

        conferirFormato(mockMvc.perform(get("/api/categorias").header("Authorization", auth)), 409, "/api/categorias")
                .andExpect(jsonPath("$.message").value("A operação conflita com dados existentes. Atualize os dados e tente de novo."))
                .andExpect(content().string(not(containsString("fk_transacao_categoria"))))
                .andExpect(content().string(not(containsString("constraint"))))
                .andExpect(content().string(not(containsString("statement"))));

        // O detalhe fica no log do servidor, para quem for investigar.
        assertThat(log.getOut()).contains("Restrição do banco recusou GET /api/categorias").contains("fk_transacao_categoria");
    }

    @Test
    void erroInesperadoResponde500GenericoEDeixaOStackTraceNoLog(CapturedOutput log) throws Exception {
        doThrow(new IllegalStateException("senha do banco: s3gr3d0"))
                .when(categoriaService).listar(anyLong(), anyBoolean());

        conferirFormato(mockMvc.perform(get("/api/categorias").header("Authorization", auth)), 500, "/api/categorias")
                .andExpect(jsonPath("$.message").value("Erro interno. Tente novamente mais tarde."))
                .andExpect(content().string(not(containsString("s3gr3d0"))))
                .andExpect(content().string(not(containsString("IllegalStateException"))))
                .andExpect(content().string(not(containsString("at com."))));

        assertThat(log.getOut())
                .contains("Erro inesperado em GET /api/categorias")
                .contains("java.lang.IllegalStateException: senha do banco: s3gr3d0")
                .contains("at com.gerenciador.financas"); // o stack trace
    }

    @Test
    void semConfiguracaoOEspiaoUsaOServicoDeVerdade() throws Exception {
        // Nenhuma falha configurada aqui: o espião se comporta como o service normal.
        mockMvc.perform(get("/api/categorias").header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(CATEGORIAS_DO_CADASTRO)));
    }

    // ---------- auxiliares ----------

    /** Confere o status e os campos que todo corpo de erro tem. */
    private ResultActions conferirFormato(ResultActions resposta, int status, String caminho) throws Exception {
        return resposta
                .andExpect(status().is(status))
                .andExpect(jsonPath("$.timestamp").isString())
                .andExpect(jsonPath("$.status").value(status))
                .andExpect(jsonPath("$.error").isString())
                .andExpect(jsonPath("$.message").isString())
                .andExpect(jsonPath("$.path").value(caminho));
    }

    /** POST de uma transação válida, com um dos campos trocado pelo trecho de JSON informado. */
    private ResultActions criarTransacaoCom(String campoTrocado) throws Exception {
        String nomeDoCampo = campoTrocado.substring(0, campoTrocado.indexOf(':'));
        StringBuilder json = new StringBuilder("{");
        String[][] campos = {
                {"\"descricao\"", "\"descricao\": \"Teste\""},
                {"\"valor\"", "\"valor\": 10.00"},
                {"\"data\"", "\"data\": \"2026-06-01\""},
                {"\"tipo\"", "\"tipo\": \"DESPESA\""},
                {"\"contaId\"", "\"contaId\": " + carteira(auth)}
        };
        for (String[] campo : campos) {
            if (json.length() > 1) {
                json.append(", ");
            }
            json.append(campo[0].equals(nomeDoCampo.trim()) ? campoTrocado : campo[1]);
        }
        json.append("}");
        return mockMvc.perform(post("/api/transacoes").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content(json.toString()));
    }
}
