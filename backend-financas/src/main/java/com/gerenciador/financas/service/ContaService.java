package com.gerenciador.financas.service;

import com.gerenciador.financas.dto.ContaRequestDTO;
import com.gerenciador.financas.dto.ContaResponseDTO;
import com.gerenciador.financas.model.Conta;
import com.gerenciador.financas.model.TipoConta;
import com.gerenciador.financas.model.Usuario;
import com.gerenciador.financas.repository.ContaRepository;
import com.gerenciador.financas.repository.TransacaoRepository;
import com.gerenciador.financas.repository.UsuarioRepository;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.Collectors;

/**
 * Mesmo padrão do CategoriaService: todos os métodos recebem o ID do usuário logado e só
 * trabalham com as contas dele. A conta de outro usuário é tratada como inexistente (404).
 */
@Service
@RequiredArgsConstructor
public class ContaService {

    /** Nome da conta que todo usuário ganha no cadastro. */
    public static final String CARTEIRA = "Carteira";

    private final ContaRepository contaRepository;
    private final TransacaoRepository transacaoRepository;
    private final UsuarioRepository usuarioRepository;

    @Transactional(readOnly = true)
    public List<ContaResponseDTO> listar(Long usuarioId) {
        return contaRepository.findByUsuarioId(usuarioId).stream()
                .map(ContaResponseDTO::fromEntity)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public ContaResponseDTO buscarPorId(Long id, Long usuarioId) {
        return ContaResponseDTO.fromEntity(buscarDoUsuario(id, usuarioId));
    }

    @Transactional
    public ContaResponseDTO criar(ContaRequestDTO dto, Long usuarioId) {
        Conta conta = Conta.builder()
                .nome(dto.getNome())
                .tipo(dto.getTipo())
                .saldoInicial(dto.getSaldoInicial())
                .dataSaldoInicial(dto.getDataSaldoInicial())
                .usuario(usuarioRepository.getReferenceById(usuarioId))
                .build();
        return ContaResponseDTO.fromEntity(contaRepository.save(conta));
    }

    /**
     * Cria a "Carteira" do usuário recém-cadastrado, com saldo zero a partir de hoje. É chamado
     * pelo AuthService.registrar, na mesma transação do cadastro (como as categorias padrão).
     */
    @Transactional
    public void criarCarteira(Usuario usuario) {
        Conta carteira = Conta.builder()
                .nome(CARTEIRA)
                .tipo(TipoConta.CARTEIRA)
                .saldoInicial(BigDecimal.ZERO)
                .dataSaldoInicial(LocalDate.now())
                .usuario(usuario)
                .build();
        contaRepository.save(carteira);
    }

    @Transactional
    public ContaResponseDTO atualizar(Long id, ContaRequestDTO dto, Long usuarioId) {
        Conta conta = buscarDoUsuario(id, usuarioId);
        conta.setNome(dto.getNome());
        conta.setTipo(dto.getTipo());
        conta.setSaldoInicial(dto.getSaldoInicial());
        conta.setDataSaldoInicial(dto.getDataSaldoInicial());
        return ContaResponseDTO.fromEntity(contaRepository.save(conta));
    }

    @Transactional
    public void deletar(Long id, Long usuarioId) {
        // Dono primeiro: a conta de outro usuário responde 404, nunca o 409 abaixo.
        Conta conta = buscarDoUsuario(id, usuarioId);
        if (transacaoRepository.existsByContaId(id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "A conta possui transações e não pode ser excluída.");
        }
        contaRepository.delete(conta);
    }

    /**
     * Busca a conta entre as do usuário. Também é usado pelo TransacaoService, para garantir que
     * a conta de uma transação é do mesmo dono.
     */
    @Transactional(readOnly = true)
    public Conta buscarDoUsuario(Long id, Long usuarioId) {
        return contaRepository.findByIdAndUsuarioId(id, usuarioId)
                .orElseThrow(() -> new EntityNotFoundException("Conta não encontrada com o ID: " + id));
    }
}
