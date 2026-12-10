package com.gerenciador.financas.model;

public enum TipoConta {
    CORRENTE,
    CARTEIRA,
    POUPANCA,
    INVESTIMENTO,
    // Cartão de crédito (item 21): saldo negativo é o que se deve. Compra = despesa no cartão;
    // pagamento da fatura = transferência de outra conta para o cartão; estorno = receita no cartão.
    CARTAO_CREDITO
}
