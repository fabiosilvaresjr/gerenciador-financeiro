package com.gerenciador.financas.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * Resumo do mês (GET /api/resumo).
 *
 * - mes: o mês resumido (AAAA-MM); quando a requisição não manda, é o mês atual.
 * - contaId: a conta do resumo, ou null quando ele é de todas as contas.
 * - totalReceitas / totalDespesas: soma das transações com data no mês (as mesmas que
 *   GET /api/transacoes?mes= lista, inclusive as futuras do mês e as "fora do saldo").
 * - resultado: totalReceitas − totalDespesas (negativo quando o mês fecha no vermelho).
 * - despesasPorCategoria: só categorias com despesa no mês, da maior para a menor. O percentual é a
 *   parte de cada uma no totalDespesas, com 1 casa (ex.: 36.5); a soma pode dar 99.9 ou 100.1 por
 *   causa do arredondamento, e uma categoria muito pequena pode dar 0.0.
 * - saldoAtual: saldo de HOJE (não do fim do mês escolhido) de todas as contas, ou só da conta do filtro.
 *
 * Os valores em dinheiro vão sempre com 2 casas (0.00, e não 0).
 */
public record ResumoMensalResponseDTO(
        String mes,
        Long contaId,
        BigDecimal totalReceitas,
        BigDecimal totalDespesas,
        BigDecimal resultado,
        List<DespesaPorCategoria> despesasPorCategoria,
        BigDecimal saldoAtual) {

    public record DespesaPorCategoria(CategoriaResumo categoria, BigDecimal total, BigDecimal percentual) {
    }

    public record CategoriaResumo(Long id, String nome) {
    }
}
