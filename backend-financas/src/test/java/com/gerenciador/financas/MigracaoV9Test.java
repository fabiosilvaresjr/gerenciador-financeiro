package com.gerenciador.financas;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A V9 (transferência e cartão de crédito) aplicada sobre um banco com dados de antes dela: nada é
 * apagado nem alterado, e as receitas e despesas antigas passam nos CHECKs novos.
 */
class MigracaoV9Test extends MigracaoTestBase {

    @Test
    void v9AceitaOsDadosAntigosSemAlterarNadaEPassaAAceitarTransferenciaECartao() {
        DriverManagerDataSource bancoNovo = criarBancoVazio("migracao_v9");
        JdbcTemplate jdbc = new JdbcTemplate(bancoNovo);

        // 1. Schema como estava antes desta tarefa.
        migrarAte(bancoNovo, "8");

        // 2. Dados antigos: dois usuários, cada um com a sua conta, uma receita e uma despesa.
        Long ana = criarUsuarioComConta(jdbc, "ana", "CORRENTE");
        Long bruno = criarUsuarioComConta(jdbc, "bruno", "POUPANCA");
        criarTransacao(jdbc, ana, "RECEITA", "Salário", "3000.00");
        criarTransacao(jdbc, ana, "DESPESA", "Mercado", "120.50");
        criarTransacao(jdbc, bruno, "DESPESA", "Aluguel", "900.00");
        List<Map<String, Object>> antes = transacoes(jdbc);

        // 3. Aplica a V9.
        migrarAte(bancoNovo, "9");

        // Nenhuma transação apagada nem alterada, e nenhuma ganhou conta de destino.
        assertThat(transacoes(jdbc)).isEqualTo(antes);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM transacao WHERE conta_destino_id IS NOT NULL", Integer.class))
                .isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM conta", Integer.class)).isEqualTo(2);

        // categoria_id passou a aceitar nulo (só a transferência fica sem categoria).
        assertThat(jdbc.queryForObject("""
                SELECT is_nullable FROM information_schema.columns
                WHERE table_name = 'transacao' AND column_name = 'categoria_id'
                """, String.class)).isEqualTo("YES");

        // Depois da V9, o banco aceita uma conta de cartão e uma transferência da Ana para ela.
        jdbc.update("""
                INSERT INTO conta (usuario_id, nome, tipo, saldo_inicial, data_saldo_inicial)
                VALUES (?, 'Cartão', 'CARTAO_CREDITO', -1500.00, DATE '2026-06-01')
                """, ana);
        jdbc.update("""
                INSERT INTO transacao (descricao, valor, data, tipo, conta_id, conta_destino_id, usuario_id)
                SELECT 'Pagamento da fatura', 1500.00, DATE '2026-06-10', 'TRANSFERENCIA',
                       (SELECT id FROM conta WHERE usuario_id = ? AND nome = 'Conta'),
                       (SELECT id FROM conta WHERE usuario_id = ? AND nome = 'Cartão'), ?
                """, ana, ana, ana);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM transacao WHERE tipo = 'TRANSFERENCIA'", Integer.class))
                .isEqualTo(1);
    }

    // ---------- auxiliares ----------

    private Long criarUsuarioComConta(JdbcTemplate jdbc, String username, String tipoDaConta) {
        jdbc.update("INSERT INTO usuarios (username, email, password) VALUES (?, ?, 'x')", username, username + "@exemplo.com");
        Long id = jdbc.queryForObject("SELECT id FROM usuarios WHERE username = ?", Long.class, username);
        jdbc.update("INSERT INTO categoria (nome, usuario_id) VALUES ('Geral', ?)", id);
        jdbc.update("""
                INSERT INTO conta (usuario_id, nome, tipo, saldo_inicial, data_saldo_inicial)
                VALUES (?, 'Conta', ?, 0.00, DATE '2026-01-01')
                """, id, tipoDaConta);
        return id;
    }

    private void criarTransacao(JdbcTemplate jdbc, Long usuarioId, String tipo, String descricao, String valor) {
        jdbc.update("""
                INSERT INTO transacao (descricao, valor, data, tipo, categoria_id, conta_id, usuario_id)
                SELECT ?, CAST(? AS NUMERIC), DATE '2026-05-10', ?, c.id, k.id, ?
                FROM categoria c JOIN conta k ON k.usuario_id = c.usuario_id
                WHERE c.usuario_id = ?
                """, descricao, valor, tipo, usuarioId, usuarioId);
    }

    // Todas as colunas que existiam antes da V9, linha a linha.
    private List<Map<String, Object>> transacoes(JdbcTemplate jdbc) {
        return jdbc.queryForList("""
                SELECT id, descricao, valor, data, tipo, categoria_id, conta_id, usuario_id
                FROM transacao ORDER BY id
                """);
    }
}
