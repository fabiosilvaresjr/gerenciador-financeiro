package com.gerenciador.financas;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;

/**
 * Relógio parado, que os testes podem acertar para o instante que quiserem.
 *
 * Substitui o Clock da aplicação (RelogioConfig) nos testes de integração. Assim "hoje" é sempre
 * o mesmo dia, rode o teste quando rodar, e um teste pode simular um horário específico
 * (por exemplo, 22h em Brasília, quando em UTC já é o dia seguinte).
 */
public class RelogioDeTeste extends Clock {

    private final ZoneId fuso;
    private Instant agora;

    public RelogioDeTeste(ZoneId fuso, Instant agora) {
        this.fuso = fuso;
        this.agora = agora;
    }

    public void ajustar(Instant novoInstante) {
        this.agora = novoInstante;
    }

    @Override
    public ZoneId getZone() {
        return fuso;
    }

    @Override
    public Clock withZone(ZoneId outroFuso) {
        return new RelogioDeTeste(outroFuso, agora);
    }

    @Override
    public Instant instant() {
        return agora;
    }
}
