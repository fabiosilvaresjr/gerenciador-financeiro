package com.gerenciador.financas.dto;

import com.gerenciador.financas.model.Conta;
import com.gerenciador.financas.model.TipoTransacao;
import com.gerenciador.financas.model.Transacao;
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
public class TransacaoResponseDTO {

    private Long id;
    private String descricao;
    private BigDecimal valor;
    private LocalDate data;
    private TipoTransacao tipo;
    // null na transferência (ela não tem categoria).
    private CategoriaResponseDTO categoria;
    // Na transferência, a conta de onde o dinheiro saiu.
    private ContaResumoDTO conta;
    // Só na transferência (null na receita e na despesa): a conta que recebeu o dinheiro.
    private ContaResumoDTO contaDestino;

    // true quando a data é anterior à dataSaldoInicial da conta: a transação foi aceita, mas não
    // entra no saldo. Uma transação futura NÃO é marcada: ela entra no saldo sozinha quando o dia chegar.
    // Na transferência, basta estar fora do saldo de UMA das duas contas: cada conta tem a sua data, e
    // o usuário precisa saber que pelo menos um dos lados não foi contado.
    private boolean foraDoSaldo;

    public static TransacaoResponseDTO fromEntity(Transacao transacao) {
        return TransacaoResponseDTO.builder()
                .id(transacao.getId())
                .descricao(transacao.getDescricao())
                .valor(transacao.getValor())
                .data(transacao.getData())
                .tipo(transacao.getTipo())
                .categoria(transacao.getCategoria() != null ? CategoriaResponseDTO.fromEntity(transacao.getCategoria()) : null)
                .conta(ContaResumoDTO.fromEntity(transacao.getConta()))
                .contaDestino(transacao.getContaDestino() != null ? ContaResumoDTO.fromEntity(transacao.getContaDestino()) : null)
                .foraDoSaldo(foraDoSaldo(transacao.getData(), transacao.getConta())
                        || foraDoSaldo(transacao.getData(), transacao.getContaDestino()))
                .build();
    }

    // A data é anterior ao saldo inicial da conta? Conta nula (receita/despesa não têm destino): não.
    private static boolean foraDoSaldo(LocalDate data, Conta conta) {
        return conta != null && data.isBefore(conta.getDataSaldoInicial());
    }
}
