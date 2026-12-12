package com.gerenciador.financas.controller;

import com.gerenciador.financas.IntegracaoTestBase;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.hamcrest.Matchers.aMapWithSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * O actuator existe só para o healthcheck do contêiner (item 22): o /actuator/health responde sem
 * token e sem detalhes; nenhum outro endpoint do actuator fica exposto.
 */
class ActuatorIntegracaoTest extends IntegracaoTestBase {

    @Test
    void healthRespondeSemTokenESoComOStatus() throws Exception {
        mockMvc.perform(get("/actuator/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                // Sem "components"/"details": nada sobre o banco (versão, URL) sai daqui.
                .andExpect(jsonPath("$", aMapWithSize(1)));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/actuator", "/actuator/env", "/actuator/info", "/actuator/beans", "/actuator/health/db"})
    void outrosEndpointsDoActuatorExigemToken(String rota) throws Exception {
        // Só o /actuator/health é público; o resto cai na regra "autenticado" (401 do AuthEntryPointJwt).
        mockMvc.perform(get(rota)).andExpect(status().isUnauthorized());
    }

    @ParameterizedTest
    @ValueSource(strings = {"/actuator/env", "/actuator/info", "/actuator/beans", "/actuator/metrics"})
    void outrosEndpointsDoActuatorNaoEstaoExpostosNemComToken(String rota) throws Exception {
        String auth = registrarELogar("maria");
        // Com token, a segurança deixa passar, mas o endpoint não existe (só o health está exposto).
        mockMvc.perform(get(rota).header("Authorization", auth)).andExpect(status().isNotFound());
    }
}
