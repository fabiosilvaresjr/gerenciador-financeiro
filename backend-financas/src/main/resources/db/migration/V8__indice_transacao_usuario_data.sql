-- A tela principal lista as transações de UM usuário num MÊS (item 12), mais recentes primeiro.
-- Com o índice composto (usuario_id, data), o banco acha o usuário e, dentro dele, vai direto
-- às datas do mês, que já estão em ordem de data (como o (conta_id, data) da V7 faz para a conta).
CREATE INDEX idx_transacao_usuario_data ON transacao (usuario_id, data);

-- O índice só de usuario_id (V3) fica redundante: o composto também serve para buscas só por
-- usuario_id, porque ela é a primeira coluna (listagem sem filtro, checagem da FK ao apagar um
-- usuário). Ele é apagado depois de o novo existir, para nunca ficar sem índice nessa coluna.
DROP INDEX idx_transacao_usuario;
