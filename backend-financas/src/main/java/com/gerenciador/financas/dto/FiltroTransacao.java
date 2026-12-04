package com.gerenciador.financas.dto;

import java.time.LocalDate;
import java.time.YearMonth;

/**
 * Os filtros da listagem de transações, todos opcionais (null = sem esse filtro).
 *
 * - mes: o mês inteiro, do dia 1 ao último dia (o back calcula se são 28, 29, 30 ou 31 dias).
 * - de / ate: intervalo livre, com as duas pontas incluídas; pode vir só um dos dois.
 *   Não pode vir junto com mes.
 * - categoriaId / contaId: só as transações dessa categoria / conta (do próprio usuário).
 *
 * Um record é uma classe só de dados: o Java cria o construtor, os getters (mes(), de()...),
 * equals, hashCode e toString.
 */
public record FiltroTransacao(YearMonth mes, LocalDate de, LocalDate ate, Long categoriaId, Long contaId) {
}
