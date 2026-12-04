package com.gerenciador.financas.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;
import java.time.ZoneId;

/**
 * O "relógio" da aplicação. Quem precisa saber que dia é hoje recebe este Clock e usa
 * LocalDate.now(clock), em vez de LocalDate.now().
 *
 * Por quê:
 * - Nos testes, o relógio é trocado por um parado numa data conhecida, então "hoje" não depende
 *   do dia em que os testes rodam.
 * - O fuso fica fixo em Brasília. Servidores, Docker e CI costumam rodar em UTC: às 21h em
 *   Brasília já é o dia seguinte em UTC, e uma transação de "amanhã" entraria no saldo 3 horas antes.
 */
@Configuration
public class RelogioConfig {

    public static final ZoneId FUSO = ZoneId.of("America/Sao_Paulo");

    @Bean
    public Clock relogio() {
        return Clock.system(FUSO);
    }
}
