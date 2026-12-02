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

        // 2. Dados antigos:
        //    - a Ana tem 3 transações, gravadas fora de ordem: a mais antiga (10/03) não é a primeira;
        //    - o Bruno tem 1, mais recente que a mais antiga da Ana (se a migration usasse a data
        //      mais antiga de TODOS os usuários, ele receberia 10/03 e o teste pegaria);
        //    - a Carla não tem nenhuma.
        Long ana = criarUsuario(jdbc, "ana");
        Long bruno = criarUsuario(jdbc, "bruno");
        Long carla = criarUsuario(jdbc, "carla");
        criarTransacao(jdbc, ana, "Compras da Ana", "2026-11-25");
        criarTransacao(jdbc, ana, "Aluguel da Ana", "2026-03-10");
        criarTransacao(jdbc, ana, "Feira da Ana", "2026-08-01");
        criarTransacao(jdbc, bruno, "Compras do Bruno", "2026-09-15");
        List<Long> transacoesAntes = jdbc.queryForList("SELECT id FROM transacao ORDER BY id", Long.class);

        // 3. Aplica a V6.
        migrarAte(bancoNovo, "6");

        // Cada usuário ganhou exatamente uma Carteira, com saldo zero.
        List<Map<String, Object>> contas = jdbc.queryForList(
                "SELECT usuario_id, nome, tipo, saldo_inicial FROM conta ORDER BY usuario_id");
        assertThat(contas).extracting(c -> ((Number) c.get("usuario_id")).longValue()).containsExactly(ana, bruno, carla);
        assertThat(contas).extracting(c -> c.get("nome")).containsOnly("Carteira");
        assertThat(contas).extracting(c -> c.get("tipo")).containsOnly("CARTEIRA");
        assertThat(contas).extracting(c -> c.get("saldo_inicial").toString()).containsOnly("0.00");

        // (a) Usuário com várias transações: a data do saldo inicial é a da mais antiga.
        assertThat(dataDaCarteira(jdbc, ana)).isEqualTo(LocalDate.of(2026, 3, 10));
        // ...e é calculada por usuário: o Bruno fica com a data da transação dele.
        assertThat(dataDaCarteira(jdbc, bruno)).isEqualTo(LocalDate.of(2026, 9, 15));
        // (b) Usuário sem transações: a data de hoje.
        assertThat(dataDaCarteira(jdbc, carla)).isEqualTo(LocalDate.now());

        // (c) Nenhuma transação foi apagada (mesmos IDs de antes)...
        List<Long> transacoesDepois = jdbc.queryForList("SELECT id FROM transacao ORDER BY id", Long.class);
        assertThat(transacoesDepois).isEqualTo(transacoesAntes);
        // ...e todas estão na Carteira do próprio dono.
        Integer naCarteiraDoDono = jdbc.queryForObject("""
                SELECT COUNT(*) FROM transacao t JOIN conta c ON c.id = t.conta_id
                WHERE c.usuario_id = t.usuario_id AND c.nome = 'Carteira'
                """, Integer.class);
        assertThat(naCarteiraDoDono).isEqualTo(transacoesAntes.size());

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

    private void criarTransacao(JdbcTemplate jdbc, Long usuarioId, String descricao, String data) {
        jdbc.update("""
                INSERT INTO transacao (descricao, valor, data, tipo, categoria_id, usuario_id)
                SELECT ?, 50.00, CAST(? AS DATE), 'DESPESA', id, usuario_id
                FROM categoria WHERE usuario_id = ? AND sem_categoria
                """, descricao, data, usuarioId);
    }

    private LocalDate dataDaCarteira(JdbcTemplate jdbc, Long usuarioId) {
        return jdbc.queryForObject(
                "SELECT data_saldo_inicial FROM conta WHERE usuario_id = ? AND nome = 'Carteira'",
                LocalDate.class, usuarioId);
    }
}
