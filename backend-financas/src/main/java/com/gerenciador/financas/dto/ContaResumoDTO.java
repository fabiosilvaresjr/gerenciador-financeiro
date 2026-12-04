package com.gerenciador.financas.dto;

import com.gerenciador.financas.model.Conta;
import com.gerenciador.financas.model.TipoConta;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * A conta vista de dentro de uma transação: só o que identifica a conta.
 *
 * Não tem o saldo de propósito. Se a transação trouxesse a conta completa (ContaResponseDTO), listar
 * 50 transações calcularia o saldo 50 vezes (o problema "N+1": uma consulta para a lista e mais uma
 * para cada item). Quem quer o saldo pede a conta em /api/contas.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ContaResumoDTO {

    private Long id;
    private String nome;
    private TipoConta tipo;

    public static ContaResumoDTO fromEntity(Conta conta) {
        return ContaResumoDTO.builder()
                .id(conta.getId())
                .nome(conta.getNome())
                .tipo(conta.getTipo())
                .build();
    }
}
