package com.gerenciador.financas.controller;

import com.gerenciador.financas.IntegracaoTestBase;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Swagger DESLIGADO (item 19): é o padrão do application.properties e o que vale no jar e na imagem
 * de casa. Roda no contexto comum dos testes, sem mudar nenhuma propriedade: se alguém trocar o padrão
 * para ligado, é aqui que quebra.
 *
 * Desligado, as rotas do Swagger não são públicas (sem token: 401, como qualquer rota) e nem existem
 * (com token: 404). Em casa há mais duas barreiras: o compose fixa SWAGGER_LIGADO=false e o nginx só
 * repassa /api (a fumaça confere as duas).
 */
class SwaggerDesligadoIntegracaoTest extends IntegracaoTestBase {

    @Autowired
    private Environment ambiente;

    static List<String> rotasDoSwagger() {
        return List.of("/v3/api-docs", "/v3/api-docs/swagger-config", "/swagger-ui.html",
                "/swagger-ui/index.html", "/webjars/swagger-ui/index.html");
    }

    @Test
    void chaveDoSwaggerComecaDesligada() {
        // O que vale quando ninguém passa SWAGGER_LIGADO (o jar, a imagem de casa, estes testes).
        assertThat(ambiente.getProperty("financas.swagger.ligado")).isEqualTo("false");
        assertThat(ambiente.getProperty("springdoc.api-docs.enabled")).isEqualTo("false");
        assertThat(ambiente.getProperty("springdoc.swagger-ui.enabled")).isEqualTo("false");
    }

    @ParameterizedTest
    @MethodSource("rotasDoSwagger")
    void semTokenAsRotasDoSwaggerPedemLogin(String rota) throws Exception {
        // Não estão liberadas: caem na regra "autenticado" (401 do AuthEntryPointJwt), como /api/contas.
        mockMvc.perform(get(rota)).andExpect(status().isUnauthorized());
    }

    @ParameterizedTest
    @MethodSource("rotasDoSwagger")
    void comTokenAsRotasDoSwaggerNaoExistem(String rota) throws Exception {
        String auth = registrarELogar("maria");
        mockMvc.perform(get(rota).header("Authorization", auth)).andExpect(status().isNotFound());
    }
}
