package com.gerenciador.financas.dto;

import com.gerenciador.financas.model.Conta;
import com.gerenciador.financas.model.TipoConta;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ContaResponseDTO {

    private Long id;
    private String nome;
    private TipoConta tipo;
    private BigDecimal saldoInicial;
    private LocalDate dataSaldoInicial;

    // Calculado, não gravado: saldo inicial + receitas − despesas com data entre a
    // dataSaldoInicial e hoje (as duas pontas incluídas). Ver ContaService.
    private BigDecimal saldoAtual;

    // Quantas transações da conta têm data ANTERIOR à dataSaldoInicial e por isso não entram no saldo.
    // É um aviso para o usuário corrigir a data da transação ou a dataSaldoInicial.
    private long transacoesForaDoSaldo;

    /** O saldo e a contagem vêm calculados pelo ContaService (a entidade não os tem). */
    public static ContaResponseDTO fromEntity(Conta conta, BigDecimal saldoAtual, long transacoesForaDoSaldo) {
        return ContaResponseDTO.builder()
                .id(conta.getId())
                .nome(conta.getNome())
                .tipo(conta.getTipo())
                .saldoInicial(conta.getSaldoInicial())
                .dataSaldoInicial(conta.getDataSaldoInicial())
                .saldoAtual(saldoAtual)
                .transacoesForaDoSaldo(transacoesForaDoSaldo)
                .build();
    }
}
