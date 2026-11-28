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

    public static ContaResponseDTO fromEntity(Conta conta) {
        return ContaResponseDTO.builder()
                .id(conta.getId())
                .nome(conta.getNome())
                .tipo(conta.getTipo())
                .saldoInicial(conta.getSaldoInicial())
                .dataSaldoInicial(conta.getDataSaldoInicial())
                .build();
    }
}
