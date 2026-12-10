package com.gerenciador.financas.dto;

import com.gerenciador.financas.model.TipoConta;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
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
public class ContaRequestDTO {

    @NotBlank(message = "O nome da conta é obrigatório")
    @Size(max = 100, message = "O nome da conta deve ter no máximo 100 caracteres")
    private String nome;

    @NotNull(message = "O tipo da conta é obrigatório (CORRENTE, CARTEIRA, POUPANCA, INVESTIMENTO ou CARTAO_CREDITO)")
    private TipoConta tipo;

    // Pode ser zero ou negativo (ex.: conta que começa no cheque especial, ou a fatura em aberto de
    // um cartão de crédito).
    // @Digits segue a coluna NUMERIC(15, 2): até 13 dígitos inteiros e 2 decimais.
    @NotNull(message = "O saldo inicial é obrigatório (use 0 se a conta começa zerada)")
    @Digits(integer = 13, fraction = 2, message = "O saldo inicial deve ter no máximo 13 dígitos inteiros e 2 decimais")
    private BigDecimal saldoInicial;

    @NotNull(message = "A data do saldo inicial é obrigatória")
    private LocalDate dataSaldoInicial;
}
