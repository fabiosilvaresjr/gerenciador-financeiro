package com.gerenciador.financas.repository;

import com.gerenciador.financas.model.Transacao;
import org.springframework.data.jpa.domain.Specification;

import java.time.LocalDate;

/**
 * As "peças" dos filtros da listagem de transações (item 12).
 *
 * Cada método devolve UMA condição do WHERE. O TransacaoService junta com .and(...) só as peças dos
 * filtros que vieram na requisição, e o Spring Data monta uma única consulta com elas. Assim, 4 filtros
 * opcionais não viram 16 métodos findByUsuarioIdAndDataBetweenAndCategoriaIdAnd... no repository.
 *
 * Os nomes dos campos ("usuario", "data"...) são os atributos da entidade Transacao, não as colunas.
 */
public final class TransacaoSpecs {

    private TransacaoSpecs() {
    }

    /** Só as transações do usuário. Entra SEMPRE: é o que garante que um usuário não vê as do outro. */
    public static Specification<Transacao> doUsuario(Long usuarioId) {
        return (raiz, consulta, cb) -> cb.equal(raiz.get("usuario").get("id"), usuarioId);
    }

    /** data >= inicio (o primeiro dia entra). */
    public static Specification<Transacao> aPartirDe(LocalDate inicio) {
        return (raiz, consulta, cb) -> cb.greaterThanOrEqualTo(raiz.get("data"), inicio);
    }

    /** data <= fim (o último dia entra). */
    public static Specification<Transacao> ate(LocalDate fim) {
        return (raiz, consulta, cb) -> cb.lessThanOrEqualTo(raiz.get("data"), fim);
    }

    public static Specification<Transacao> daCategoria(Long categoriaId) {
        return (raiz, consulta, cb) -> cb.equal(raiz.get("categoria").get("id"), categoriaId);
    }

    /**
     * As transações em que a conta aparece: como a conta da receita/despesa, como a origem ou como o
     * destino de uma transferência. Assim, a lista do banco mostra também o pagamento da fatura do cartão.
     */
    public static Specification<Transacao> daConta(Long contaId) {
        return (raiz, consulta, cb) -> cb.or(
                cb.equal(raiz.get("conta").get("id"), contaId),
                cb.equal(raiz.get("contaDestino").get("id"), contaId));
    }
}
