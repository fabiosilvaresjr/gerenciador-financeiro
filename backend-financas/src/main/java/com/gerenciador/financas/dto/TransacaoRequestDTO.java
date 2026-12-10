package com.gerenciador.financas.dto;

import com.gerenciador.financas.model.TipoTransacao;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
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
public class TransacaoRequestDTO {

    @NotBlank(message = "A descrição da transação é obrigatória")
    @Size(max = 255, message = "A descrição deve ter no máximo 255 caracteres")
    private String descricao;

    // @Digits segue a coluna NUMERIC(15, 2): até 13 dígitos inteiros e 2 decimais. Sem ele, 1.239 era
    // gravado como 1.24 (e a resposta mostrava 1.239), e um valor gigante estourava a coluna (erro 500).
    // Vale para o POST e o PUT, que usam este mesmo DTO com @Valid.
    @NotNull(message = "O valor da transação é obrigatório")
    @Positive(message = "O valor da transação deve ser positivo")
    @Digits(integer = 13, fraction = 2, message = "O valor deve ter no máximo 13 dígitos inteiros e 2 decimais")
    private BigDecimal valor;

    @NotNull(message = "A data da transação é obrigatória")
    private LocalDate data;

    @NotNull(message = "O tipo da transação é obrigatório (RECEITA, DESPESA ou TRANSFERENCIA)")
    private TipoTransacao tipo;

    // Receita e despesa: opcional (sem ela, a transação vai para a "Sem categoria" do usuário).
    // Transferência: não pode vir (400).
    private Long categoriaId;

    @NotNull(message = "O ID da conta é obrigatório")
    private Long contaId;

    // Só na transferência, e obrigatória nela: a conta que recebe o dinheiro (contaId é a que paga).
    // Na receita e na despesa não pode vir (400).
    private Long contaDestinoId;
}
