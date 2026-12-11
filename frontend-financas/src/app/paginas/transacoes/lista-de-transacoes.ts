import { CurrencyPipe, DatePipe, formatDate } from '@angular/common';
import { Component, LOCALE_ID, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, ParamMap, Params, Router, RouterLink } from '@angular/router';
import { Subject, catchError, combineLatest, map, of, startWith, switchMap } from 'rxjs';
import { diaAnterior, hojeLocal } from '../../compartilhado/datas';
import { ehMes, mesAnterior, mesAtual, proximoMes } from '../../compartilhado/meses';
import { compararNomes } from '../../compartilhado/ordenacao';
import { ErroApi } from '../../core/erros/erro-api';
import { Categoria, CategoriasService } from '../../dados/categorias';
import { Conta, ContasService } from '../../dados/contas';
import { ResumoDoMes, ResumoService } from '../../dados/resumo';
import { FiltroDeTransacoes, Transacao, TransacoesService } from '../../dados/transacoes';

/**
 * O que a tela mostra, lido da URL (?mes=&contaId=&categoriaId=, ou ?ate= no modo período).
 * Na URL, o F5, o voltar do navegador e um link compartilhado mantêm o mês e os filtros.
 */
interface FiltroDaTela {
  /** AAAA-MM; no modo período, não é usado. */
  mes: string;
  /**
   * Modo período: todas as transações até esta data (AAAA-MM-DD), sem mês nem totais. Só se chega
   * a ele pelo link do aviso "fora do saldo" da tela de contas.
   */
  ate: string | null;
  contaId: number | null;
  categoriaId: number | null;
}

/** As transações de um dia, na ordem da API. */
interface GrupoDoDia {
  data: string;
  transacoes: Transacao[];
}

type EstadoDaLista = 'carregando' | 'pronta' | 'falhou' | 'filtro-inexistente';

const FORMATO_DA_DATA = /^\d{4}-\d{2}-\d{2}$/;

function lerId(texto: string | null): number | null {
  const id = texto === null ? NaN : Number(texto);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function lerFiltro(parametros: ParamMap): FiltroDaTela {
  const ate = parametros.get('ate');
  const mes = parametros.get('mes');
  return {
    // Um ?mes= inválido (digitado à mão) cai no mês atual em vez de dar erro.
    mes: ehMes(mes) ? mes : mesAtual(),
    ate: ate !== null && FORMATO_DA_DATA.test(ate) ? ate : null,
    contaId: lerId(parametros.get('contaId')),
    categoriaId: lerId(parametros.get('categoriaId')),
  };
}

/**
 * Transações do mês (/transacoes), agrupadas por dia, com navegação entre meses, filtros por conta
 * e categoria e os totais do mês no topo.
 *
 * O front não soma nada: os totais vêm do /api/resumo, e cada valor da lista vem da API.
 */
@Component({
  selector: 'app-lista-de-transacoes',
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
  ],
  templateUrl: './lista-de-transacoes.html',
  styleUrl: './lista-de-transacoes.scss',
})
export class ListaDeTransacoes implements OnInit {
  private readonly transacoesService = inject(TransacoesService);
  private readonly resumoService = inject(ResumoService);
  private readonly contasService = inject(ContasService);
  private readonly categoriasService = inject(CategoriasService);
  private readonly roteador = inject(Router);
  private readonly rota = inject(ActivatedRoute);
  private readonly locale = inject(LOCALE_ID);

  protected readonly filtro = signal<FiltroDaTela>(lerFiltro(this.rota.snapshot.queryParamMap));
  protected readonly periodo = computed(() => this.filtro().ate !== null);
  protected readonly noMesAtual = computed(() => this.filtro().mes === mesAtual());

  private readonly transacoes = signal<Transacao[]>([]);
  protected readonly estado = signal<EstadoDaLista>('carregando');
  protected readonly resumo = signal<ResumoDoMes | null>(null);
  protected readonly resumoFalhou = signal(false);

  private readonly contas = signal<Conta[]>([]);
  private readonly categorias = signal<Categoria[]>([]);
  protected readonly contasEmOrdem = computed(() =>
    [...this.contas()].sort((a, b) => compararNomes(a.nome, b.nome)),
  );
  // Com as arquivadas (meses antigos usam categorias que hoje estão arquivadas) e a
  // "Sem categoria" por último, como na tela de categorias.
  protected readonly categoriasEmOrdem = computed(() =>
    [...this.categorias()].sort(
      (a, b) => Number(a.semCategoria) - Number(b.semCategoria) || compararNomes(a.nome, b.nome),
    ),
  );

  // Os nomes dos controles são os da URL (e da API).
  protected readonly filtros = inject(NonNullableFormBuilder).group({
    contaId: [null as number | null],
    categoriaId: [null as number | null],
  });

  /** As transações agrupadas por dia. A API já manda em ordem; aqui só se juntam as seguidas. */
  protected readonly grupos = computed(() => {
    const grupos: GrupoDoDia[] = [];
    for (const transacao of this.transacoes()) {
      const ultimo = grupos.at(-1);
      if (ultimo?.data === transacao.data) {
        ultimo.transacoes.push(transacao);
      } else {
        grupos.push({ data: transacao.data, transacoes: [transacao] });
      }
    }
    return grupos;
  });

  // Para o "Tentar de novo": refaz as buscas com o mesmo filtro.
  private readonly recarregar = new Subject<void>();

  constructor() {
    const filtro$ = this.rota.queryParamMap.pipe(map(lerFiltro));
    const pedido$ = combineLatest([filtro$, this.recarregar.pipe(startWith(undefined))]).pipe(
      map(([filtro]) => filtro),
    );

    // switchMap: ao trocar de mês rápido, a resposta de um mês antigo é descartada.
    pedido$
      .pipe(
        switchMap((filtro) => {
          this.filtro.set(filtro);
          this.filtros.setValue(
            { contaId: filtro.contaId, categoriaId: filtro.categoriaId },
            { emitEvent: false },
          );
          this.estado.set('carregando');
          return this.transacoesService.listar(this.filtroDaApi(filtro)).pipe(
            map((lista) => ({ lista, erro: null })),
            catchError((erro: unknown) => of({ lista: [] as Transacao[], erro })),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(({ lista, erro }) => {
        this.transacoes.set(lista);
        if (erro === null) {
          this.estado.set('pronta');
        } else if (erro instanceof ErroApi && erro.status === 404) {
          // A conta ou a categoria do filtro não existe (excluída, ou de outro usuário).
          this.estado.set('filtro-inexistente');
        } else {
          this.estado.set('falhou');
        }
      });

    pedido$
      .pipe(
        switchMap((filtro) => {
          this.resumo.set(null);
          this.resumoFalhou.set(false);
          // O resumo é de um mês: no modo período não há totais.
          if (filtro.ate !== null) {
            return of(null);
          }
          return this.resumoService.doMes(filtro.mes, filtro.contaId ?? undefined).pipe(
            catchError(() => {
              this.resumoFalhou.set(true);
              return of(null);
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((resumo) => this.resumo.set(resumo));

    this.filtros.valueChanges.pipe(takeUntilDestroyed()).subscribe(({ contaId, categoriaId }) => {
      const { mes, ate } = this.filtro();
      void this.irPara({
        ...(ate === null ? { mes } : { ate }),
        contaId: contaId ?? undefined,
        categoriaId: categoriaId ?? undefined,
      });
    });
  }

  ngOnInit(): void {
    // Só para os filtros: se falhar, os seletores ficam só com "Todas".
    this.contasService.listar().subscribe({
      next: (contas) => this.contas.set(contas),
      error: () => undefined,
    });
    this.categoriasService.listar(true).subscribe({
      next: (categorias) => this.categorias.set(categorias),
      error: () => undefined,
    });
  }

  protected tentarDeNovo(): void {
    this.recarregar.next();
  }

  protected mesAnterior(): void {
    this.irParaOMes(mesAnterior(this.filtro().mes));
  }

  protected proximoMes(): void {
    this.irParaOMes(proximoMes(this.filtro().mes));
  }

  /** Sai do modo período (ou de outro mês) para o mês atual, mantendo os filtros. */
  protected irParaOMesAtual(): void {
    this.irParaOMes(mesAtual());
  }

  protected limparFiltros(): void {
    const { mes, ate } = this.filtro();
    void this.irPara(ate === null ? { mes } : { ate });
  }

  /** Os parâmetros da URL atual, levados ao formulário (e trazidos de volta por ele). */
  protected parametrosDaLista(): Params {
    const { mes, ate, contaId, categoriaId } = this.filtro();
    return {
      ...(ate === null ? { mes } : { ate }),
      ...(contaId === null ? {} : { contaId }),
      ...(categoriaId === null ? {} : { categoriaId }),
    };
  }

  /** "Hoje", "Ontem" ou "seg., 8 de dez." (com o ano, se não for o deste ano). */
  protected rotuloDoDia(data: string): string {
    const hoje = hojeLocal();
    if (data === hoje) {
      return 'Hoje';
    }
    if (data === diaAnterior(hoje)) {
      return 'Ontem';
    }
    const formato =
      data.slice(0, 4) === hoje.slice(0, 4) ? "EEE, d 'de' MMM" : "EEE, d 'de' MMM 'de' y";
    return formatDate(data, formato, this.locale);
  }

  /**
   * O sinal na frente do valor, posto como texto (o valor da API é sempre positivo):
   * receita "+", despesa "−". A transferência não muda o total de quem vê todas as contas
   * (sem sinal); vendo uma conta só, ela sai (−) ou entra (+) nessa conta.
   */
  protected sinal(transacao: Transacao): '+' | '−' | '' {
    switch (transacao.tipo) {
      case 'RECEITA':
        return '+';
      case 'DESPESA':
        return '−';
      default: {
        const contaDoFiltro = this.filtro().contaId;
        if (contaDoFiltro === transacao.conta.id) {
          return '−';
        }
        if (contaDoFiltro === transacao.contaDestino?.id) {
          return '+';
        }
        return '';
      }
    }
  }

  protected nomeDaConta(id: number | null): string | null {
    return this.contas().find((c) => c.id === id)?.nome ?? null;
  }

  private irParaOMes(mes: string): void {
    const { contaId, categoriaId } = this.filtro();
    void this.irPara({
      mes,
      contaId: contaId ?? undefined,
      categoriaId: categoriaId ?? undefined,
    });
  }

  private irPara(parametros: Params): Promise<boolean> {
    return this.roteador.navigate(['/transacoes'], { queryParams: parametros });
  }

  private filtroDaApi(filtro: FiltroDaTela): FiltroDeTransacoes {
    return {
      ...(filtro.ate === null ? { mes: filtro.mes } : { ate: filtro.ate }),
      ...(filtro.contaId === null ? {} : { contaId: filtro.contaId }),
      ...(filtro.categoriaId === null ? {} : { categoriaId: filtro.categoriaId }),
    };
  }
}
