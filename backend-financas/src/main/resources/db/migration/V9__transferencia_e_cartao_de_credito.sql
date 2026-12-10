-- Item 21: transferência entre contas e cartão de crédito. Não apaga nem altera nenhuma linha.
--
-- Uma transferência é UMA linha de transacao com tipo = 'TRANSFERENCIA': conta_id é a origem (de onde
-- o dinheiro sai) e conta_destino_id é o destino (para onde vai). Ela não tem categoria, porque não é
-- gasto nem ganho: o dinheiro só muda de lugar.

-- 1) Conta de destino. Nula nas receitas e despesas.
--    ON DELETE RESTRICT explícito: o banco recusa apagar uma conta que é destino de alguma transferência,
--    na hora, sem depender de quem apaga (o ContaService já responde 409 antes; isto é a última defesa).
ALTER TABLE transacao ADD COLUMN conta_destino_id BIGINT;
ALTER TABLE transacao ADD CONSTRAINT fk_transacao_conta_destino
    FOREIGN KEY (conta_destino_id) REFERENCES conta(id) ON DELETE RESTRICT;

-- O saldo de uma conta procura também as transferências que CHEGAM nela, numa faixa de datas: o mesmo
-- índice composto que a V7 criou para conta_id, agora para o destino.
CREATE INDEX idx_transacao_conta_destino_data ON transacao (conta_destino_id, data);

-- 2) A transferência não tem categoria, então a coluna passa a aceitar nulo. Receita e despesa
--    continuam obrigadas a ter categoria pela regra 4 (o service usa a "Sem categoria" quando falta).
ALTER TABLE transacao ALTER COLUMN categoria_id DROP NOT NULL;

-- 3) Os tipos aceitos (os mesmos do enum TipoTransacao). Até aqui a coluna aceitava qualquer texto.
ALTER TABLE transacao ADD CONSTRAINT ck_transacao_tipo
    CHECK (tipo IN ('RECEITA', 'DESPESA', 'TRANSFERENCIA'));

-- 4) Consistência: nem um INSERT direto no banco grava uma transferência pela metade.
--    - transferência: tem destino, não tem categoria, e o destino é outra conta;
--    - receita ou despesa: tem categoria e não tem destino.
ALTER TABLE transacao ADD CONSTRAINT ck_transacao_transferencia CHECK (
    (tipo = 'TRANSFERENCIA' AND conta_destino_id IS NOT NULL AND categoria_id IS NULL AND conta_destino_id <> conta_id)
    OR
    (tipo <> 'TRANSFERENCIA' AND conta_destino_id IS NULL AND categoria_id IS NOT NULL)
);

-- 5) Cartão de crédito é um tipo de conta (os mesmos valores do enum TipoConta). Um CHECK não pode ser
--    alterado: apaga-se o antigo e cria-se o novo, com o mesmo nome. 'CARTAO_CREDITO' tem 14 letras e
--    cabe no VARCHAR(20).
ALTER TABLE conta DROP CONSTRAINT ck_conta_tipo;
ALTER TABLE conta ADD CONSTRAINT ck_conta_tipo
    CHECK (tipo IN ('CORRENTE', 'CARTEIRA', 'POUPANCA', 'INVESTIMENTO', 'CARTAO_CREDITO'));
