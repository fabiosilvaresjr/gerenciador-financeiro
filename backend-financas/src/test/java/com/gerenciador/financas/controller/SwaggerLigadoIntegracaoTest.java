package com.gerenciador.financas.controller;

import com.gerenciador.financas.IntegracaoTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasKey;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Swagger LIGADO (item 19), como no ./mvnw spring-boot:run do desenvolvimento.
 *
 * A propriedade diferente faz esta classe ter um contexto Spring próprio (o terceiro dos testes; aceito
 * no desenho). As rotas do Swagger ficam públicas, mas só elas: o resto da API continua exigindo token.
 */
@TestPropertySource(properties = "financas.swagger.ligado=true")
class SwaggerLigadoIntegracaoTest extends IntegracaoTestBase {

    @Test
    void documentacaoEPaginaRespondemSemToken() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.openapi").exists())
                .andExpect(jsonPath("$.paths", hasKey("/api/resumo")));
        mockMvc.perform(get("/v3/api-docs/swagger-config")).andExpect(status().isOk());
        mockMvc.perform(get("/swagger-ui/index.html"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("swagger-ui")));
    }

    @Test
    void liberarOSwaggerNaoLiberaOResto() throws Exception {
        mockMvc.perform(get("/api/contas")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/resumo")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/actuator/env")).andExpect(status().isUnauthorized());
        // Os arquivos do webjar continuam sem mapeamento próprio (só o /swagger-ui/** do springdoc).
        mockMvc.perform(get("/webjars/swagger-ui/index.html")).andExpect(status().isUnauthorized());
    }

    @Test
    void botaoAuthorizeUsaBearerEmTodaAApi() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(jsonPath("$.components.securitySchemes.bearerAuth.type").value("http"))
                .andExpect(jsonPath("$.components.securitySchemes.bearerAuth.scheme").value("bearer"))
                .andExpect(jsonPath("$.components.securitySchemes.bearerAuth.bearerFormat").value("JWT"))
                // Requisito global: toda operação sem "security" própria pede o token (cadeado).
                .andExpect(jsonPath("$.security[0].bearerAuth").exists())
                .andExpect(jsonPath("$.paths['/api/contas'].get.security").doesNotExist());
    }

    @Test
    void cadastroLoginRefreshELogoutAparecemSemCadeado() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(jsonPath("$.paths['/api/auth/register'].post.security", empty()))
                .andExpect(jsonPath("$.paths['/api/auth/login'].post.security", empty()))
                .andExpect(jsonPath("$.paths['/api/auth/refresh'].post.security", empty()))
                .andExpect(jsonPath("$.paths['/api/auth/logout'].post.security", empty()));
    }

    @Test
    void mesApareceComOFormatoAAAAMM() throws Exception {
        // Sem a correção, o springdoc mostrava o YearMonth como texto qualquer (2026-06-01 daria 400).
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(jsonPath("$.paths['/api/resumo'].get.parameters[?(@.name == 'mes')].schema.pattern")
                        .value("^\\d{4}-(0[1-9]|1[0-2])$"))
                .andExpect(jsonPath("$.paths['/api/transacoes'].get.parameters[?(@.name == 'mes')].schema.example")
                        .value("2026-06"));
    }

    @Test
    void dinheiroSaiComoNumero() throws Exception {
        // BigDecimal: número no JSON, como a API devolve (e o @Positive do valor vira exclusiveMinimum).
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(jsonPath("$.components.schemas.TransacaoRequestDTO.properties.valor.type").value("number"))
                .andExpect(jsonPath("$.components.schemas.TransacaoRequestDTO.properties.valor.exclusiveMinimum").value(0))
                .andExpect(jsonPath("$.components.schemas.ResumoMensalResponseDTO.properties.totalDespesas.type").value("number"))
                .andExpect(jsonPath("$.components.schemas.ContaResponseDTO.properties.saldoAtual.type").value("number"));
    }
}
