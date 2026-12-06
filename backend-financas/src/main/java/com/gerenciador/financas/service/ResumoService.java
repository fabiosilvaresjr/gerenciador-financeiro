package com.gerenciador.financas.service;

import com.gerenciador.financas.dto.ResumoMensalResponseDTO;
import com.gerenciador.financas.dto.ResumoMensalResponseDTO.CategoriaResumo;
import com.gerenciador.financas.dto.ResumoMensalResponseDTO.DespesaPorCategoria;
import com.gerenciador.financas.model.Conta;
import com.gerenciador.financas.model.TipoTransacao;
import com.gerenciador.financas.repository.SomaPorCategoria;
import com.gerenciador.financas.repository.TransacaoRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.Collator;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * Resumo do mês (item 17): totais de receitas e despesas, resultado, despesas por categoria e saldo.
 *
 * Os totais vêm de UMA consulta agrupada por categoria e tipo (o banco soma; o Java só separa as poucas
 * linhas que voltam). O saldo vem do ContaService, para a regra do saldo ficar num lugar só.
 */
@Service
@RequiredArgsConstructor
public class ResumoService {

    // Desempate pelo nome como um brasileiro espera: "Água" antes de "Alimentação". Comparar String
    // direto (ou deixar o banco ordenar com o collation "C") poria "Água" depois de "Zebra", porque
    // compara os códigos das letras e "Á" vem depois de todas as letras sem acento.
    // Uma instância só serve para todas as requisições: o compare do Collator do Java é sincronizado.
    private static final Collator NOME_EM_PORTUGUES = Collator.getInstance(Locale.forLanguageTag("pt-BR"));

    private static final Comparator<DespesaPorCategoria> MAIOR_DESPESA_PRIMEIRO =
            Comparator.comparing((DespesaPorCategoria d) -> d.total()).reversed()
                    .thenComparing(d -> d.categoria().nome(), NOME_EM_PORTUGUES)
                    .thenComparing(d -> d.categoria().id());

    private final TransacaoRepository transacaoRepository;
    private final ContaService contaService;
    // Diz que mês é agora (no fuso de Brasília), quando a requisição não manda o mês. Ver RelogioConfig.
    private final Clock relogio;

    /**
     * @param mes     o mês do resumo; null = o mês atual
     * @param contaId null = todas as contas; senão, a resposta inteira (totais, categorias e saldo) é só
     *                dessa conta. Conta de outro usuário ou inexistente → 404.
     */
    @Transactional(readOnly = true)
    public ResumoMensalResponseDTO resumir(Long usuarioId, YearMonth mes, Long contaId) {
        YearMonth mesDoResumo = mes != null ? mes : YearMonth.now(relogio);
        LocalDate inicio = mesDoResumo.atDay(1);
        LocalDate fim = mesDoResumo.atEndOfMonth();

        List<SomaPorCategoria> somas;
        BigDecimal saldoAtual;
        if (contaId == null) {
            somas = transacaoRepository.somarPorCategoria(usuarioId, inicio, fim);
            saldoAtual = contaService.saldoAtualConsolidado(usuarioId);
        } else {
            Conta conta = contaService.buscarDoUsuario(contaId, usuarioId);
            somas = transacaoRepository.somarPorCategoriaDaConta(usuarioId, contaId, inicio, fim);
            saldoAtual = contaService.saldoAtual(conta);
        }

        BigDecimal totalReceitas = BigDecimal.ZERO;
        BigDecimal totalDespesas = BigDecimal.ZERO;
        List<DespesaPorCategoria> despesasPorCategoria = new ArrayList<>();
        for (SomaPorCategoria soma : somas) {
            if (soma.tipo() == TipoTransacao.RECEITA) {
                totalReceitas = totalReceitas.add(soma.total());
            } else {
                totalDespesas = totalDespesas.add(soma.total());
                despesasPorCategoria.add(new DespesaPorCategoria(
                        new CategoriaResumo(soma.categoriaId(), soma.categoriaNome()), duasCasas(soma.total())));
            }
        }
        despesasPorCategoria.sort(MAIOR_DESPESA_PRIMEIRO);

        return new ResumoMensalResponseDTO(
                mesDoResumo.toString(),
                contaId,
                duasCasas(totalReceitas),
                duasCasas(totalDespesas),
                duasCasas(totalReceitas.subtract(totalDespesas)),
                despesasPorCategoria,
                duasCasas(saldoAtual));
    }

    // BigDecimal.ZERO não tem casas decimais e sairia no JSON como 0; com setScale(2) sai 0.00.
    // Os valores do banco já têm 2 casas (NUMERIC(15,2)), então o arredondamento nunca muda nada.
    private BigDecimal duasCasas(BigDecimal valor) {
        return valor.setScale(2, RoundingMode.HALF_EVEN);
    }
}
