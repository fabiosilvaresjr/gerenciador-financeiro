package com.gerenciador.financas.service;

import com.gerenciador.financas.dto.FiltroTransacao;
import com.gerenciador.financas.dto.TransacaoRequestDTO;
import com.gerenciador.financas.dto.TransacaoResponseDTO;
import com.gerenciador.financas.model.Categoria;
import com.gerenciador.financas.model.Conta;
import com.gerenciador.financas.model.Transacao;
import com.gerenciador.financas.repository.TransacaoRepository;
import com.gerenciador.financas.repository.TransacaoSpecs;
import com.gerenciador.financas.repository.UsuarioRepository;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;
import java.util.stream.Collectors;

/**
 * Todos os métodos recebem o ID do usuário logado (vindo do token) e só trabalham com as
 * transações dele. A transação de outro usuário é tratada como inexistente (404), e a categoria
 * e a conta informadas também precisam ser do usuário.
 */
@Service
@RequiredArgsConstructor
public class TransacaoService {

    private final TransacaoRepository transacaoRepository;
    private final CategoriaService categoriaService;
    private final ContaService contaService;
    private final UsuarioRepository usuarioRepository;

    // Mais recentes primeiro; no mesmo dia, a lançada por último (maior id) primeiro. O desempate deixa
    // a ordem sempre a mesma: sem ele, o banco devolve as transações do mesmo dia em qualquer ordem.
    private static final Sort MAIS_RECENTES_PRIMEIRO = Sort.by(Sort.Order.desc("data"), Sort.Order.desc("id"));

    /**
     * Lista as transações do usuário, com os filtros que vierem (todos opcionais e acumulativos:
     * cada filtro a mais restringe a lista). Sem nenhum filtro, traz todas.
     *
     * - mes junto com de/ate, ou de depois de ate → 400.
     * - categoria ou conta de outro usuário (ou inexistente) → 404, a mesma resposta para os dois casos.
     */
    @Transactional(readOnly = true)
    public List<TransacaoResponseDTO> listar(Long usuarioId, FiltroTransacao filtro) {
        if (filtro.mes() != null && (filtro.de() != null || filtro.ate() != null)) {
            throw requisicaoInvalida("Use o filtro 'mes' ou o intervalo 'de'/'ate', não os dois juntos.");
        }
        if (filtro.de() != null && filtro.ate() != null && filtro.de().isAfter(filtro.ate())) {
            throw requisicaoInvalida("A data 'de' não pode ser depois da data 'ate'.");
        }

        // O mês vira um intervalo: do dia 1 ao último dia dele (atEndOfMonth sabe se são 28, 29, 30 ou 31).
        LocalDate inicio = filtro.mes() != null ? filtro.mes().atDay(1) : filtro.de();
        LocalDate fim = filtro.mes() != null ? filtro.mes().atEndOfMonth() : filtro.ate();

        // A peça do usuário entra sempre; as outras, só se o filtro veio.
        Specification<Transacao> filtros = TransacaoSpecs.doUsuario(usuarioId);
        if (inicio != null) {
            filtros = filtros.and(TransacaoSpecs.aPartirDe(inicio));
        }
        if (fim != null) {
            filtros = filtros.and(TransacaoSpecs.ate(fim));
        }
        if (filtro.categoriaId() != null) {
            // Só confere o dono (404 se não for do usuário). A categoria arquivada pode ser filtrada:
            // filtrar é consultar o histórico, não lançar transação nova nela.
            categoriaService.buscarDoUsuario(filtro.categoriaId(), usuarioId);
            filtros = filtros.and(TransacaoSpecs.daCategoria(filtro.categoriaId()));
        }
        if (filtro.contaId() != null) {
            contaService.buscarDoUsuario(filtro.contaId(), usuarioId);
            filtros = filtros.and(TransacaoSpecs.daConta(filtro.contaId()));
        }

        return transacaoRepository.findAll(filtros, MAIS_RECENTES_PRIMEIRO).stream()
                .map(TransacaoResponseDTO::fromEntity)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public TransacaoResponseDTO buscarPorId(Long id, Long usuarioId) {
        return TransacaoResponseDTO.fromEntity(buscarDoUsuario(id, usuarioId));
    }

    @Transactional
    public TransacaoResponseDTO criar(TransacaoRequestDTO dto, Long usuarioId) {
        // Sem categoria → "Sem categoria"; de outro usuário → 404; arquivada → 409.
        Categoria categoria = categoriaService.buscarParaTransacao(dto.getCategoriaId(), usuarioId);
        // Conta de outro usuário → 404, igual a uma conta que não existe.
        Conta conta = contaService.buscarDoUsuario(dto.getContaId(), usuarioId);

        Transacao transacao = Transacao.builder()
                .descricao(dto.getDescricao())
                .valor(dto.getValor())
                .data(dto.getData())
                .tipo(dto.getTipo())
                .categoria(categoria)
                .conta(conta)
                .usuario(usuarioRepository.getReferenceById(usuarioId))
                .build();

        Transacao salva = transacaoRepository.save(transacao);
        return TransacaoResponseDTO.fromEntity(salva);
    }

    @Transactional
    public TransacaoResponseDTO atualizar(Long id, TransacaoRequestDTO dto, Long usuarioId) {
        Transacao transacao = buscarDoUsuario(id, usuarioId);
        Categoria categoria = categoriaDaAtualizacao(transacao, dto.getCategoriaId(), usuarioId);
        Conta conta = contaService.buscarDoUsuario(dto.getContaId(), usuarioId);

        transacao.setDescricao(dto.getDescricao());
        transacao.setValor(dto.getValor());
        transacao.setData(dto.getData());
        transacao.setTipo(dto.getTipo());
        transacao.setCategoria(categoria);
        transacao.setConta(conta);

        Transacao atualizada = transacaoRepository.save(transacao);
        return TransacaoResponseDTO.fromEntity(atualizada);
    }

    @Transactional
    public void deletar(Long id, Long usuarioId) {
        transacaoRepository.delete(buscarDoUsuario(id, usuarioId));
    }

    /**
     * Uma transação antiga pode continuar na categoria dela mesmo que ela tenha sido arquivada
     * (senão não daria para corrigir o valor ou a descrição). A regra do arquivamento só vale
     * para a categoria nova, quando a transação muda de categoria.
     */
    private Categoria categoriaDaAtualizacao(Transacao transacao, Long categoriaId, Long usuarioId) {
        Categoria atual = transacao.getCategoria();
        if (categoriaId != null && categoriaId.equals(atual.getId())) {
            return atual;
        }
        return categoriaService.buscarParaTransacao(categoriaId, usuarioId);
    }

    private ResponseStatusException requisicaoInvalida(String mensagem) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, mensagem);
    }

    private Transacao buscarDoUsuario(Long id, Long usuarioId) {
        return transacaoRepository.findByIdAndUsuarioId(id, usuarioId)
                .orElseThrow(() -> new EntityNotFoundException("Transação não encontrada com o ID: " + id));
    }
}
