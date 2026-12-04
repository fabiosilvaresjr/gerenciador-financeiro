-- O saldo da conta (item 11) e os filtros por data (item 12) buscam as transações de UMA conta
-- numa FAIXA de datas. Um índice composto (conta_id, data) funciona como uma lista telefônica
-- ordenada por (sobrenome, nome): o banco acha a conta e, dentro dela, vai direto às datas pedidas.
CREATE INDEX idx_transacao_conta_data ON transacao (conta_id, data);

-- O índice só de conta_id (V6) fica redundante: o composto também serve para buscas só por
-- conta_id, porque ela é a primeira coluna (existsByContaId, checagem da FK ao excluir uma conta).
-- Ele é apagado depois de o novo existir, para nunca ficar sem índice nessa coluna.
DROP INDEX idx_transacao_conta;
