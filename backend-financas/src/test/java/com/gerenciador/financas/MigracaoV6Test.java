package com.gerenciador.financas;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Testa a migration V6 (conta) num banco que já tem usuários e transações: aplica as migrations
 * até a V5, grava dados "antigos" e aí aplica a V6 (ver MigracaoTestBase).
 */
class MigracaoV6Test extends MigracaoTestBase {

    @Test
    void v6CriaACarteiraDeCadaUsuarioEMoveAsTransacoesParaElaSemApagarNada() {
        DriverManagerDataSource bancoNovo = criarBancoVazio("migracao_v6");
        JdbcTemplate jdbc = new JdbcTemplate(bancoNovo);

        // 1. Schema como estava antes desta tarefa.
        migrarAte(bancoNovo, "5");

        // 2. Dados antigos: a Ana com 2 transações, o Bruno com 1 e a Carla sem nenhuma.
        Long ana = criarUsuario(jdbc, "ana");
        Long bruno = criarUsuario(jdbc, "bruno");
        Long carla = criarUsuario(jdbc, "carla");
        criarTransacao(jdbc, ana, "Compras da Ana");
        criarTransacao(jdbc, ana, "Feira da Ana");
        criarTransacao(jdbc, bruno, "Compras do Bruno");

        // 3. Aplica a V6.
        migrarAte(bancoNovo, "6");

        // Cada usuário ganhou exatamente uma Carteira, zerada a partir do dia da migration.
        List<Map<String, Object>> contas = jdbc.queryForList(
                "SELECT usuario_id, nome, tipo, saldo_inicial, data_saldo_inicial FROM conta ORDER BY usuario_id");
        assertThat(contas).extracting(c -> ((Number) c.get("usuario_id")).longValue()).containsExactly(ana, bruno, carla);
        assertThat(contas).extracting(c -> c.get("nome")).containsOnly("Carteira");
        assertThat(contas).extracting(c -> c.get("tipo")).containsOnly("CARTEIRA");
        assertThat(contas).extracting(c -> c.get("saldo_inicial").toString()).containsOnly("0.00");
        assertThat(contas).extracting(c -> c.get("data_saldo_inicial").toString()).containsOnly(LocalDate.now().toString());

        // Nenhuma transação foi apagada, e cada uma está na Carteira do próprio dono.
        Integer total = jdbc.queryForObject("SELECT COUNT(*) FROM transacao", Integer.class);
        Integer naCarteiraDoDono = jdbc.queryForObject("""
                SELECT COUNT(*) FROM transacao t JOIN conta c ON c.id = t.conta_id
                WHERE c.usuario_id = t.usuario_id AND c.nome = 'Carteira'
                """, Integer.class);
        assertThat(total).isEqualTo(3);
        assertThat(naCarteiraDoDono).isEqualTo(3);

        // A coluna terminou NOT NULL.
        String aceitaNulo = jdbc.queryForObject("""
                SELECT is_nullable FROM information_schema.columns
                WHERE table_name = 'transacao' AND column_name = 'conta_id'
                """, String.class);
        assertThat(aceitaNulo).isEqualTo("NO");
    }

    // ---------- auxiliares ----------

    private Long criarUsuario(JdbcTemplate jdbc, String username) {
        jdbc.update("INSERT INTO usuarios (username, email, password) VALUES (?, ?, 'x')", username, username + "@exemplo.com");
        Long id = jdbc.queryForObject("SELECT id FROM usuarios WHERE username = ?", Long.class, username);
        jdbc.update("INSERT INTO categoria (nome, usuario_id, sem_categoria) VALUES ('Sem categoria', ?, true)", id);
        return id;
    }

    private void criarTransacao(JdbcTemplate jdbc, Long usuarioId, String descricao) {
        jdbc.update("""
                INSERT INTO transacao (descricao, valor, data, tipo, categoria_id, usuario_id)
                SELECT ?, 50.00, DATE '2026-11-25', 'DESPESA', id, usuario_id
                FROM categoria WHERE usuario_id = ? AND sem_categoria
                """, descricao, usuarioId);
    }
}
