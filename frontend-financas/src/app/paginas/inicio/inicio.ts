import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, ParamMap, Params, Router, RouterLink } from '@angular/router';
import { Subject, catchError, combineLatest, map, of, startWith, switchMap } from 'rxjs';
import { ehMes, mesAtual } from '../../compartilhado/meses';
import { NavegacaoDeMes } from '../../compartilhado/navegacao-de-mes';
import { compararNomes } from '../../compartilhado/ordenacao';
import { lerId } from '../../compartilhado/parametros-da-url';
import { percentualEmTexto } from '../../compartilhado/percentual';
import { AutenticacaoService } from '../../core/autenticacao/autenticacao.service';
import { ErroApi } from '../../core/erros/erro-api';
import { Conta, ContasService } from '../../dados/contas';
import { ResumoDoMes, ResumoService } from '../../dados/resumo';

/** O que a tela mostra, lido da URL (/?mes=&contaId=): F5 e o voltar do navegador mantêm. */
interface FiltroDoInicio {
  /** AAAA-MM */
  mes: string;
  contaId: number | null;
}

type EstadoDoResumo = 'carregando' | 'pronto' | 'falhou' | 'conta-inexistente';
type EstadoDasContas = 'carregando' | 'prontas' | 'falhou';

function lerFiltro(parametros: ParamMap): FiltroDoInicio {
  const mes = parametros.get('mes');
  return {
    // Um ?mes= inválido (digitado à mão) cai no mês atual em vez de dar erro.
    mes: ehMes(mes) ? mes : mesAtual(),
    contaId: lerId(parametros.get('contaId')),
  };
}

/**
 * Início (/), a tela depois do login: o resumo do mês (saldo de hoje, receitas, despesas,
 * resultado e despesas por categoria), com troca de mês e filtro por conta.
 *
 * O front não calcula nada com dinheiro: todos os valores e os percentuais vêm do /api/resumo.
 * As barras das categorias usam o percentual da API direto como largura.
 */
@Component({
  selector: 'app-inicio',
  imports: [
    CurrencyPipe,
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatProgressBarModule,
    MatSelectModule,
    NavegacaoDeMes,
  ],
  templateUrl: './inicio.html',
  styleUrl: './inicio.scss',
})
export class Inicio implements OnInit {
  private readonly resumoService = inject(ResumoService);
  private readonly contasService = inject(ContasService);
  private readonly roteador = inject(Router);
  private readonly rota = inject(ActivatedRoute);

  protected readonly usuario = inject(AutenticacaoService).usuario;
  protected readonly percentualEmTexto = percentualEmTexto;

  protected readonly filtro = signal<FiltroDoInicio>(lerFiltro(this.rota.snapshot.queryParamMap));
  protected readonly resumo = signal<ResumoDoMes | null>(null);
  protected readonly estadoDoResumo = signal<EstadoDoResumo>('carregando');

  private readonly contas = signal<Conta[]>([]);
  protected readonly estadoDasContas = signal<EstadoDasContas>('carregando');
  protected readonly contasEmOrdem = computed(() =>
    [...this.contas()].sort((a, b) => compararNomes(a.nome, b.nome)),
  );

  /** Primeiro uso: nenhuma conta cadastrada (a Carteira do cadastro pode ter sido excluída). */
  protected readonly semContas = computed(
    () => this.estadoDasContas() === 'prontas' && this.contas().length === 0,
  );

  protected readonly contaDoFiltro = computed(
    () => this.contas().find((c) => c.id === this.filtro().contaId) ?? null,
  );

  protected readonly noMesAtual = computed(() => this.filtro().mes === mesAtual());

  /**
   * Mês sem nenhuma receita nem despesa (pode ter transferências, que não entram nos totais).
   * Só compara com zero o que a API mandou: não é conta com dinheiro.
   */
  protected readonly mesSemLancamentos = computed(() => {
    const resumo = this.resumo();
    return resumo !== null && resumo.totalReceitas === 0 && resumo.totalDespesas === 0;
  });

  protected readonly rotuloDoSaldo = computed(() => {
    const conta = this.contaDoFiltro();
    return conta === null ? 'Saldo hoje' : `Saldo hoje · ${conta.nome}`;
  });

  /** O cartão de crédito do filtro com saldo negativo: é a fatura em aberto. */
  protected readonly faturaEmAberto = computed(() => {
    const resumo = this.resumo();
    return (
      resumo !== null && this.contaDoFiltro()?.tipo === 'CARTAO_CREDITO' && resumo.saldoAtual < 0
    );
  });

  // O nome dos controles é o da URL (e da API).
  protected readonly filtros = inject(NonNullableFormBuilder).group({
    contaId: [null as number | null],
  });

  // Para o "Tentar de novo": refaz o pedido com o mesmo filtro.
  private readonly recarregar = new Subject<void>();

  constructor() {
    const filtro$ = this.rota.queryParamMap.pipe(map(lerFiltro));

    // switchMap: ao trocar de mês rápido, a resposta de um mês antigo é descartada.
    combineLatest([filtro$, this.recarregar.pipe(startWith(undefined))])
      .pipe(
        map(([filtro]) => filtro),
        switchMap((filtro) => {
          this.filtro.set(filtro);
          this.filtros.setValue({ contaId: filtro.contaId }, { emitEvent: false });
          this.resumo.set(null);
          this.estadoDoResumo.set('carregando');
          return this.resumoService.doMes(filtro.mes, filtro.contaId ?? undefined).pipe(
            map((resumo) => ({ resumo, erro: null as unknown })),
            catchError((erro: unknown) => of({ resumo: null, erro })),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(({ resumo, erro }) => {
        this.resumo.set(resumo);
        if (resumo !== null) {
          this.estadoDoResumo.set('pronto');
        } else if (erro instanceof ErroApi && erro.status === 404) {
          // A conta do filtro não existe (excluída, ou de outro usuário).
          this.estadoDoResumo.set('conta-inexistente');
        } else {
          this.estadoDoResumo.set('falhou');
        }
      });

    this.filtros.valueChanges.pipe(takeUntilDestroyed()).subscribe(({ contaId }) => {
      void this.irPara({ mes: this.filtro().mes, contaId: contaId ?? undefined });
    });
  }

  ngOnInit(): void {
    // Para o seletor de conta, o primeiro uso e a "fatura em aberto". Se falhar, o resumo aparece
    // assim mesmo, com o seletor só com "Todas".
    this.contasService.listar().subscribe({
      next: (contas) => {
        this.contas.set(contas);
        this.estadoDasContas.set('prontas');
      },
      error: () => this.estadoDasContas.set('falhou'),
    });
  }

  protected tentarDeNovo(): void {
    this.recarregar.next();
  }

  protected verTodasAsContas(): void {
    void this.irPara({ mes: this.filtro().mes });
  }

  /** O mês e a conta, para a lista de transações (que abre no mesmo recorte). */
  protected parametrosDaLista(categoriaId?: number): Params {
    const { mes, contaId } = this.filtro();
    return {
      mes,
      ...(contaId === null ? {} : { contaId }),
      ...(categoriaId === undefined ? {} : { categoriaId }),
    };
  }

  /** "Lançar transação": o formulário volta para cá (origem=inicio) no mês e na conta de agora. */
  protected parametrosDoLancamento(): Params {
    return { origem: 'inicio', ...this.parametrosDaLista() };
  }

  private irPara(parametros: Params): Promise<boolean> {
    return this.roteador.navigate(['/'], { queryParams: parametros });
  }
}
