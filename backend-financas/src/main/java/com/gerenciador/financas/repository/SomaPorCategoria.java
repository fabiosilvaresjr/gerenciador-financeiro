package com.gerenciador.financas.repository;

import com.gerenciador.financas.model.TipoTransacao;

import java.math.BigDecimal;

/**
 * Uma linha do agrupamento do resumo do mês: quanto uma categoria somou de um tipo (receita ou
 * despesa). O banco devolve uma linha por (categoria, tipo), não uma por transação.
 *
 * É uma "projeção": a consulta JPQL monta estes objetos direto com SELECT new ...SomaPorCategoria(...),
 * sem carregar as entidades.
 */
public record SomaPorCategoria(Long categoriaId, String categoriaNome, TipoTransacao tipo, BigDecimal total) {
}
