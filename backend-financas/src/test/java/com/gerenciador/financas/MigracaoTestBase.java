package com.gerenciador.financas;

import org.flywaydb.core.Flyway;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/**
 * Base dos testes de migration com dados que já existem (ex.: MigracaoV5Test, MigracaoV6Test).
 *
 * Os testes de integração sempre começam com o banco vazio, então não mostram o que uma migration
 * faz com dados antigos. Aqui cada teste cria um banco separado no mesmo container PostgreSQL da
 * IntegracaoTestBase, aplica as migrations até uma versão, grava dados "antigos" e aí aplica a
 * migration testada. Não usa o Spring: chama o Flyway direto.
 */
abstract class MigracaoTestBase {

    protected DriverManagerDataSource criarBancoVazio(String nome) {
        // CREATE DATABASE é executado conectado ao banco principal do container.
        JdbcTemplate principal = new JdbcTemplate(dataSource(IntegracaoTestBase.POSTGRES.getDatabaseName()));
        principal.execute("DROP DATABASE IF EXISTS " + nome);
        principal.execute("CREATE DATABASE " + nome);
        return dataSource(nome);
    }

    protected void migrarAte(DriverManagerDataSource dataSource, String versao) {
        Flyway.configure()
                .dataSource(dataSource)
                .locations("classpath:db/migration")
                .target(versao)
                .load()
                .migrate();
    }

    // Conexão com um banco do mesmo container PostgreSQL dos testes de integração.
    private DriverManagerDataSource dataSource(String banco) {
        String url = "jdbc:postgresql://%s:%d/%s".formatted(
                IntegracaoTestBase.POSTGRES.getHost(), IntegracaoTestBase.POSTGRES.getFirstMappedPort(), banco);
        return new DriverManagerDataSource(url,
                IntegracaoTestBase.POSTGRES.getUsername(), IntegracaoTestBase.POSTGRES.getPassword());
    }
}
