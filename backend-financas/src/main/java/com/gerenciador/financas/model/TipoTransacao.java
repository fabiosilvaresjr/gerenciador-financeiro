package com.gerenciador.financas.model;

public enum TipoTransacao {
    RECEITA,
    DESPESA,
    // Dinheiro que sai de uma conta (conta) e entra em outra (contaDestino). Não tem categoria e não
    // entra nos totais de receitas e despesas do resumo (item 21).
    TRANSFERENCIA
}
