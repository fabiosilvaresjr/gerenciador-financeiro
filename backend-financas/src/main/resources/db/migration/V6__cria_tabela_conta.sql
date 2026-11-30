-- Conta (Carteira, Nubank, Itaú...): toda transação passa a acontecer numa conta do usuário.

CREATE TABLE conta (
    id BIGSERIAL PRIMARY KEY,
    usuario_id BIGINT NOT NULL,
    nome VARCHAR(100) NOT NULL,
    tipo VARCHAR(20) NOT NULL,
    -- Saldo da conta na data_saldo_inicial. Não existe coluna de saldo atual: ele vai ser
    -- calculado a partir das transações (item 11 do ROADMAP).
    saldo_inicial NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    data_saldo_inicial DATE NOT NULL,
    CONSTRAINT fk_conta_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
    -- Os mesmos valores do enum TipoConta.
    CONSTRAINT ck_conta_tipo CHECK (tipo IN ('CORRENTE', 'CARTEIRA', 'POUPANCA', 'INVESTIMENTO'))
);
CREATE INDEX idx_conta_usuario ON conta(usuario_id);

-- Cada usuário que já existe ganha uma "Carteira" (os novos ganham no cadastro).
-- A data do saldo inicial é a da transação mais antiga do usuário, para que as transações
-- movidas para a Carteira logo abaixo fiquem dentro do saldo (o saldo conta só as transações
-- a partir dessa data). Usuário sem transações: a data de hoje.
INSERT INTO conta (usuario_id, nome, tipo, saldo_inicial, data_saldo_inicial)
SELECT u.id, 'Carteira', 'CARTEIRA', 0.00,
       COALESCE((SELECT MIN(t.data) FROM transacao t WHERE t.usuario_id = u.id), CURRENT_DATE)
FROM usuarios u;

-- Transação → conta. Em três passos, para não perder as transações que já existem:
-- 1) a coluna nasce aceitando nulo; 2) cada transação vai para a Carteira do próprio dono;
-- 3) só então a coluna vira NOT NULL.
ALTER TABLE transacao ADD COLUMN conta_id BIGINT;

UPDATE transacao t
SET conta_id = (SELECT c.id FROM conta c WHERE c.usuario_id = t.usuario_id);

ALTER TABLE transacao ALTER COLUMN conta_id SET NOT NULL;
ALTER TABLE transacao ADD CONSTRAINT fk_transacao_conta
    FOREIGN KEY (conta_id) REFERENCES conta(id);
CREATE INDEX idx_transacao_conta ON transacao(conta_id);
