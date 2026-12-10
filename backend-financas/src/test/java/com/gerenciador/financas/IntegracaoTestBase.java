package com.gerenciador.financas;

import com.gerenciador.financas.config.RelogioConfig;
import com.gerenciador.financas.service.CategoriaService;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.convention.TestBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Base dos testes de integração.
 *
 * - Sobe um PostgreSQL 16 descartável no Docker (Testcontainers). Não usa o banco local nem o .env.
 * - O Flyway roda as migrations de verdade nesse banco, então o schema testado é o mesmo da aplicação.
 * - MockMvc faz as requisições HTTP passando pelo filtro de segurança (JWT) e pelos controllers.
 * - Antes de cada teste, as tabelas são esvaziadas, para um teste não depender do outro.
 * - O relógio da aplicação é trocado por um parado em HOJE (meio-dia em Brasília), para "hoje" não
 *   depender do dia em que os testes rodam. Fica aqui na base para todas as classes dividirem o mesmo
 *   contexto do Spring (se só uma classe trocasse o relógio, ganharia um contexto próprio, mais lento).
 */
@SpringBootTest
@AutoConfigureMockMvc
public abstract class IntegracaoTestBase {

    // Um único container para todas as classes de teste (padrão "singleton"): ele é iniciado
    // uma vez e o Testcontainers o remove quando a JVM dos testes termina.
    // Não usamos @Container/@Testcontainers porque eles parariam o container ao fim de cada classe,
    // e o contexto do Spring (reaproveitado entre as classes) ficaria apontando para um banco morto.
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16");

    static {
        POSTGRES.start();
    }

    // Sobrescreve o application.properties: aponta para o container e define um segredo JWT só de teste
    // (assim os testes não precisam de DB_USER, DB_PASSWORD nem JWT_SECRET).
    @DynamicPropertySource
    static void propriedades(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("financas.app.jwtSecret", () -> "segredo-de-teste-com-pelo-menos-256-bits-0123456789");
        registry.add("spring.jpa.show-sql", () -> "false");
        // Estatísticas do Hibernate: permitem contar quantas consultas uma requisição fez (teste de N+1).
        registry.add("spring.jpa.properties.hibernate.generate_statistics", () -> "true");
        // ...sem o resumo que o Hibernate escreveria no log a cada sessão.
        registry.add("logging.level.org.hibernate.engine.internal.StatisticalLoggingSessionEventListener", () -> "WARN");
    }

    // ---------- Relógio ----------

    /** O "hoje" dos testes. */
    protected static final LocalDate HOJE = LocalDate.of(2026, 6, 15);

    protected static final RelogioDeTeste RELOGIO =
            new RelogioDeTeste(RelogioConfig.FUSO, HOJE.atTime(LocalTime.NOON).atZone(RelogioConfig.FUSO).toInstant());

    // @TestBean troca o bean Clock da aplicação pelo que o método estático de mesmo nome devolve.
    @TestBean
    Clock relogio;

    static Clock relogio() {
        return RELOGIO;
    }

    // Quantas categorias todo usuário ganha no cadastro: as padrão + a "Sem categoria".
    protected static final int CATEGORIAS_DO_CADASTRO = CategoriaService.CATEGORIAS_PADRAO.size() + 1;

    @Autowired
    protected MockMvc mockMvc;

    // protected: alguns testes conferem o banco direto, sem passar pela API.
    @Autowired
    protected JdbcTemplate jdbcTemplate;

    @BeforeEach
    void acertarRelogio() {
        // Um teste pode ter mudado o relógio; cada teste começa de novo em HOJE, meio-dia.
        RELOGIO.ajustar(HOJE.atTime(LocalTime.NOON).atZone(RelogioConfig.FUSO).toInstant());
    }

    @BeforeEach
    void limparBanco() {
        // "roles" fica: é preenchida pela migration V2 e não muda nos testes.
        jdbcTemplate.execute("TRUNCATE TABLE refresh_token, transacao, conta, categoria, usuario_roles, usuarios RESTART IDENTITY");
    }

    // ---------- Atalhos usados pelos testes ----------

    protected void registrar(String username, String email, String senha) throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username": "%s", "email": "%s", "password": "%s"}
                                """.formatted(username, email, senha)))
                .andExpect(status().isCreated());
    }

    protected String login(String username, String senha) throws Exception {
        MvcResult resultado = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username": "%s", "password": "%s"}
                                """.formatted(username, senha)))
                .andExpect(status().isOk())
                .andReturn();
        return lerCampo(resultado, "$.token");
    }

    /** Cadastra um usuário novo e devolve o valor pronto para o header Authorization. */
    protected String registrarELogar(String username) throws Exception {
        registrar(username, username + "@exemplo.com", "senha123");
        return "Bearer " + login(username, "senha123");
    }

    protected Long criarCategoria(String auth, String nome) throws Exception {
        MvcResult resultado = mockMvc.perform(post("/api/categorias")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"nome": "%s"}
                                """.formatted(nome)))
                .andExpect(status().isCreated())
                .andReturn();
        return lerId(resultado);
    }

    protected Long criarTransacao(String auth, String descricao, Long categoriaId) throws Exception {
        MvcResult resultado = mockMvc.perform(post("/api/transacoes")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transacaoJson(descricao, "50.00", "2026-11-25", "DESPESA", categoriaId, carteira(auth))))
                .andExpect(status().isCreated())
                .andReturn();
        return lerId(resultado);
    }

    protected Long criarConta(String auth, String nome, String saldoInicial, LocalDate dataSaldoInicial) throws Exception {
        return criarConta(auth, nome, "CORRENTE", saldoInicial, dataSaldoInicial);
    }

    protected Long criarConta(String auth, String nome, String tipo, String saldoInicial, LocalDate dataSaldoInicial)
            throws Exception {
        MvcResult resultado = mockMvc.perform(post("/api/contas")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"nome": "%s", "tipo": "%s", "saldoInicial": %s, "dataSaldoInicial": "%s"}
                                """.formatted(nome, tipo, saldoInicial, dataSaldoInicial)))
                .andExpect(status().isCreated())
                .andReturn();
        return lerId(resultado);
    }

    /** Cria uma transação com a data, o tipo e a conta pedidos e devolve o ID. */
    protected Long lancar(String auth, String tipo, String valor, LocalDate data, Long categoriaId, Long contaId)
            throws Exception {
        MvcResult resultado = mockMvc.perform(post("/api/transacoes")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transacaoJson("Lançamento", valor, data.toString(), tipo, categoriaId, contaId)))
                .andExpect(status().isCreated())
                .andReturn();
        return lerId(resultado);
    }

    protected String transacaoJson(String descricao, String valor, String data, String tipo,
            Long categoriaId, Long contaId) {
        return """
                {"descricao": "%s", "valor": %s, "data": "%s", "tipo": "%s", "categoriaId": %d, "contaId": %d}
                """.formatted(descricao, valor, data, tipo, categoriaId, contaId);
    }

    /** Cria uma transferência de origemId para destinoId e devolve o ID. */
    protected Long transferir(String auth, String valor, LocalDate data, Long origemId, Long destinoId) throws Exception {
        MvcResult resultado = mockMvc.perform(post("/api/transacoes")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transferenciaJson(valor, data.toString(), origemId, destinoId)))
                .andExpect(status().isCreated())
                .andReturn();
        return lerId(resultado);
    }

    /** Corpo de uma transferência: sem categoriaId, com contaDestinoId. */
    protected String transferenciaJson(String valor, String data, Long origemId, Long destinoId) {
        return """
                {"descricao": "Transferência", "valor": %s, "data": "%s", "tipo": "TRANSFERENCIA",
                 "contaId": %d, "contaDestinoId": %d}
                """.formatted(valor, data, origemId, destinoId);
    }

    /** ID da "Carteira" que o usuário do token ganhou no cadastro. */
    protected Long carteira(String auth) throws Exception {
        MvcResult resultado = mockMvc.perform(get("/api/contas").header("Authorization", auth))
                .andExpect(status().isOk())
                .andReturn();
        List<Number> ids = JsonPath.read(corpo(resultado), "$[?(@.nome == 'Carteira')].id");
        if (ids.size() != 1) {
            throw new IllegalStateException("Esperava uma Carteira, achei " + ids.size());
        }
        return ids.get(0).longValue();
    }

    protected Long lerId(MvcResult resultado) throws Exception {
        Number id = JsonPath.read(corpo(resultado), "$.id");
        return id.longValue();
    }

    protected String lerCampo(MvcResult resultado, String caminho) throws Exception {
        return JsonPath.read(corpo(resultado), caminho);
    }

    // O corpo vem em UTF-8; lendo assim, as mensagens com acento chegam certas.
    private String corpo(MvcResult resultado) throws Exception {
        return resultado.getResponse().getContentAsString(StandardCharsets.UTF_8);
    }
}
