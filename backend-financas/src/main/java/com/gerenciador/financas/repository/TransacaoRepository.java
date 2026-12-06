package com.gerenciador.financas.repository;

import com.gerenciador.financas.model.TipoTransacao;
import com.gerenciador.financas.model.Transacao;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

// JpaSpecificationExecutor acrescenta os findAll(Specification...): consultas montadas em tempo de
// execução com as peças da TransacaoSpecs (usado pelos filtros da listagem).
@Repository
public interface TransacaoRepository extends JpaRepository<Transacao, Long>, JpaSpecificationExecutor<Transacao> {

    // Consulta derivada do nome: "existe alguma transação com categoria.id = ?"
    boolean existsByCategoriaId(Long categoriaId);

    boolean existsByContaId(Long contaId);

    // A listagem (com ou sem filtros). O método já vem do JpaSpecificationExecutor; ele é declarado de
    // novo aqui só para receber o @EntityGraph, que faz o mesmo que um JOIN FETCH: traz a categoria e a
    // conta de cada transação na MESMA consulta. Sem ele, a resposta (que mostra as duas) faria uma
    // consulta extra para cada categoria e cada conta diferentes da lista (o problema "N+1").
    @Override
    @EntityGraph(attributePaths = {"categoria", "conta"})
    List<Transacao> findAll(Specification<Transacao> filtros, Sort ordem);

    // Busca pelo ID só entre as transações do usuário: a de outro usuário volta vazia, como se não existisse.
    Optional<Transacao> findByIdAndUsuarioId(Long id, Long usuarioId);

    /**
     * Quanto a conta ganhou (receitas) menos quanto gastou (despesas) entre duas datas, incluindo as
     * duas pontas. O banco faz a conta e devolve um número só, em vez de mandar as transações para o
     * Java somar num laço.
     *
     * - CASE: cada linha vira um número com sinal (receita positiva, despesa negativa), e o SUM só soma.
     * - COALESCE(..., 0): sem nenhuma transação no período o SUM devolve NULL, não zero.
     * - BETWEEN inclui as duas datas: a transação do dia do saldo inicial conta, e a de hoje também.
     */
    @Query("""
            SELECT COALESCE(SUM(CASE WHEN t.tipo = :receita THEN t.valor ELSE -t.valor END), 0)
            FROM Transacao t
            WHERE t.conta.id = :contaId
              AND t.data BETWEEN :inicio AND :fim
            """)
    BigDecimal somarMovimento(Long contaId, LocalDate inicio, LocalDate fim, TipoTransacao receita);

    /**
     * Resumo do mês: soma as transações do usuário entre duas datas (as duas incluídas), agrupadas por
     * categoria e tipo. Com 10 categorias voltam no máximo 20 linhas, tenha o mês quantas transações tiver.
     * A Specification dos filtros (item 12) não serve aqui: ela monta o WHERE, mas não faz GROUP BY/SUM.
     */
    @Query("""
            SELECT new com.gerenciador.financas.repository.SomaPorCategoria(c.id, c.nome, t.tipo, SUM(t.valor))
            FROM Transacao t JOIN t.categoria c
            WHERE t.usuario.id = :usuarioId
              AND t.data BETWEEN :inicio AND :fim
            GROUP BY c.id, c.nome, t.tipo
            """)
    List<SomaPorCategoria> somarPorCategoria(Long usuarioId, LocalDate inicio, LocalDate fim);

    /** O mesmo agrupamento, só com as transações de uma conta (o resumo com ?contaId=). */
    @Query("""
            SELECT new com.gerenciador.financas.repository.SomaPorCategoria(c.id, c.nome, t.tipo, SUM(t.valor))
            FROM Transacao t JOIN t.categoria c
            WHERE t.usuario.id = :usuarioId
              AND t.conta.id = :contaId
              AND t.data BETWEEN :inicio AND :fim
            GROUP BY c.id, c.nome, t.tipo
            """)
    List<SomaPorCategoria> somarPorCategoriaDaConta(Long usuarioId, Long contaId, LocalDate inicio, LocalDate fim);

    // Consulta derivada do nome: "quantas transações da conta têm data antes de ?" (data < ?, sem o igual).
    long countByContaIdAndDataBefore(Long contaId, LocalDate data);
}
