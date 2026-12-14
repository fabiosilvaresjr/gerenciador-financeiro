package com.gerenciador.financas.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.media.StringSchema;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springdoc.core.utils.SpringDocUtils;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.YearMonth;

/**
 * Documentação da API no Swagger UI (item 19), só no desenvolvimento ({@code financas.swagger.ligado}).
 *
 * O botão "Authorize" usa o esquema Bearer: faça o login em POST /api/auth/login pelo próprio Swagger,
 * copie o "token" da resposta e cole no Authorize (sem o "Bearer "). O esquema vale para a API inteira;
 * o AuthController tira o cadeado do cadastro e do login, que são públicos.
 */
@Configuration
@ConditionalOnProperty(name = "financas.swagger.ligado", havingValue = "true")
public class SwaggerConfig {

    public static final String ESQUEMA_BEARER = "bearerAuth";

    /** O que a API aceita em ?mes= (o @DateTimeFormat(pattern = "yyyy-MM") dos controllers). */
    static final String PADRAO_DO_MES = "^\\d{4}-(0[1-9]|1[0-2])$";

    @Bean
    public OpenAPI documentacaoDaApi() {
        // Sem isto, o springdoc mostra o YearMonth (parâmetro ?mes= e campo "mes" do resumo) como um
        // texto qualquer, sem dizer o formato: quem digitasse 2026-06-01 levaria um 400 sem pista.
        SpringDocUtils.getConfig().replaceWithSchema(YearMonth.class, new StringSchema()
                .pattern(PADRAO_DO_MES)
                .example("2026-06")
                .description("Mês no formato AAAA-MM"));
        return new OpenAPI()
                .info(new Info()
                        .title("Finanças API")
                        .version("v1")
                        .description("Gerenciador de finanças pessoais. Valores em dinheiro vão e voltam "
                                + "como número decimal com 2 casas (ex.: 1234.56); datas como AAAA-MM-DD."))
                .components(new Components().addSecuritySchemes(ESQUEMA_BEARER, new SecurityScheme()
                        .type(SecurityScheme.Type.HTTP)
                        .scheme("bearer")
                        .bearerFormat("JWT")
                        .description("Access token do POST /api/auth/login (vale 15 minutos).")))
                .addSecurityItem(new SecurityRequirement().addList(ESQUEMA_BEARER));
    }
}
