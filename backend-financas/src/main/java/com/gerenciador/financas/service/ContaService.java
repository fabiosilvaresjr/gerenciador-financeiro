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
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.Collectors;

/**
 * Mesmo padrão do CategoriaService: todos os métodos recebem o ID do usuário logado e só
 * trabalham com as contas dele. A conta de outro usuário é tratada como inexistente (404).
 *
 * O saldo não fica gravado em lugar nenhum: é calculado a cada resposta a partir do saldo inicial
 * e das transações (ver comSaldo), para nunca ficar diferente delas.
 */
@Service
@RequiredArgsConstructor
public class ContaService {

    /** Nome da conta que todo usuário ganha no cadastro. */
    public static final String CARTEIRA = "Carteira";

    private final ContaRepository contaRepository;
    private final TransacaoRepository transacaoRepository;
    private final UsuarioRepository usuarioRepository;
    // Diz que dia é hoje (no fuso de Brasília). Ver RelogioConfig.
    private final Clock relogio;

    @Transactional(readOnly = true)
    public List<ContaResponseDTO> listar(Long usuarioId) {
        return contaRepository.findByUsuarioId(usuarioId).stream()
                .map(this::comSaldo)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public ContaResponseDTO buscarPorId(Long id, Long usuarioId) {
        return comSaldo(buscarDoUsuario(id, usuarioId));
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
        return comSaldo(contaRepository.save(conta));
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
                .dataSaldoInicial(LocalDate.now(relogio))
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
        return comSaldo(contaRepository.save(conta));
    }

    @Transactional
    public void deletar(Long id, Long usuarioId) {
        // Dono primeiro: a conta de outro usuário responde 404, nunca o 409 abaixo.
        Conta conta = buscarDoUsuario(id, usuarioId);
        if (transacaoRepository.existsByContaIdOrContaDestinoId(id, id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "A conta possui transações e não pode ser excluída.");
        }
        contaRepository.delete(conta);
    }

    /**
     * Monta a resposta da conta com o saldo calculado:
     * saldoAtual = saldo inicial + (receitas − despesas − transferências saindo + transferências chegando,
     * com data entre a dataSaldoInicial e hoje).
     *
     * - Transação anterior à dataSaldoInicial: aceita, mas fica fora do saldo e é contada em
     *   transacoesForaDoSaldo (o saldo inicial já "contém" o que aconteceu antes dessa data).
     * - Transação futura: ainda não aconteceu, então também fica fora; entra sozinha quando o dia chegar.
     */
    private ContaResponseDTO comSaldo(Conta conta) {
        long foraDoSaldo = transacaoRepository.contarAnterioresA(conta.getId(), conta.getDataSaldoInicial());
        return ContaResponseDTO.fromEntity(conta, saldoAtual(conta), foraDoSaldo);
    }

    /**
     * O saldo de hoje da conta: saldo inicial + (receitas − despesas − transferências saindo +
     * transferências chegando, com data entre a dataSaldoInicial e hoje). É a única regra de saldo do
     * sistema: a conta (comSaldo) e o resumo do mês usam esta.
     */
    @Transactional(readOnly = true)
    public BigDecimal saldoAtual(Conta conta) {
        LocalDate hoje = LocalDate.now(relogio);
        BigDecimal movimento = transacaoRepository.somarMovimento(conta.getId(), conta.getDataSaldoInicial(), hoje);
        return conta.getSaldoInicial().add(movimento);
    }

    /**
     * Saldo consolidado: a soma do saldo de hoje de todas as contas do usuário. Faz uma consulta por
     * conta (o mesmo custo do GET /api/contas), o que é pouco: uma pessoa tem poucas contas.
     */
    @Transactional(readOnly = true)
    public BigDecimal saldoAtualConsolidado(Long usuarioId) {
        BigDecimal total = BigDecimal.ZERO;
        for (Conta conta : contaRepository.findByUsuarioId(usuarioId)) {
            total = total.add(saldoAtual(conta));
        }
        return total;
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
