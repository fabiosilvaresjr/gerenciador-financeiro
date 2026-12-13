import { DatePipe } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { Observable, forkJoin, map, of, startWith } from 'rxjs';
import {
  avisarAoFecharAPagina,
  confirmarDescarte,
} from '../../compartilhado/alteracoes-nao-salvas';
import { ComAlteracoesNaoSalvas } from '../../compartilhado/alteracoes-nao-salvas.guard';
import { guardarContaPadrao, lerContaPadrao } from '../../compartilhado/conta-padrao';
import { hojeLocal } from '../../compartilhado/datas';
import { confirmar } from '../../compartilhado/dialogo-de-confirmacao';
import { DinheiroDirective } from '../../compartilhado/dinheiro.directive';
import { mensagemDoCampo } from '../../compartilhado/mensagem-do-campo';
import { mesDaData } from '../../compartilhado/meses';
import { compararNomes } from '../../compartilhado/ordenacao';
import { AvisosService } from '../../core/erros/avisos.service';
import { aplicarErros } from '../../core/erros/aplicar-erros';
import { ErroApi } from '../../core/erros/erro-api';
import { Categoria, CategoriasService } from '../../dados/categorias';
import { Conta, ContasService } from '../../dados/contas';
import {
  DadosDaTransacao,
  TIPOS_DE_TRANSACAO,
  TipoTransacao,
  Transacao,
  TransacoesService,
} from '../../dados/transacoes';

/** Os filtros da lista que o formulário recebe e devolve ao voltar para ela. */
const PARAMETROS_DA_LISTA = ['mes', 'ate', 'contaId', 'categoriaId'] as const;
/** O que o Início (dashboard) manda e recebe de volta: ele só tem mês e conta. */
const PARAMETROS_DO_INICIO = ['mes', 'contaId'] as const;

/**
 * Criar (/transacoes/nova) e editar (/transacoes/:id/editar) uma receita, despesa ou
 * transferência. Feito para lançar um gasto em poucos toques no celular: tipo Despesa, valor
 * primeiro (com o foco), conta lembrada do último lançamento e a data de hoje.
 *
 * O valor é sempre positivo (é o tipo que diz se entra ou sai), então o campo de dinheiro não tem
 * o seletor "Tenho / Devo".
 */
@Component({
  selector: 'app-formulario-de-transacao',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    DinheiroDirective,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MatSelectModule,
  ],
  templateUrl: './formulario-de-transacao.html',
  styleUrl: './formulario-de-transacao.scss',
  host: { '(window:beforeunload)': 'aoFecharAPagina($event)' },
})
export class FormularioDeTransacao implements OnInit, AfterViewInit, ComAlteracoesNaoSalvas {
  private readonly transacoesService = inject(TransacoesService);
  private readonly contasService = inject(ContasService);
  private readonly categoriasService = inject(CategoriasService);
  private readonly avisos = inject(AvisosService);
  private readonly dialogo = inject(MatDialog);
  private readonly roteador = inject(Router);
  private readonly rota = inject(ActivatedRoute);

  /**
   * Aberto pelo Início (?origem=inicio): Cancelar e salvar voltam para o Início, não para a lista.
   * Só esse valor muda alguma coisa; qualquer outro (ou nenhum) volta para Transações.
   */
  private readonly veioDoInicio = this.rota.snapshot.queryParamMap.get('origem') === 'inicio';
  protected readonly telaDeVolta = this.veioDoInicio ? '/' : '/transacoes';
  protected readonly nomeDaTelaDeVolta = this.veioDoInicio ? 'o Início' : 'Transações';

  protected readonly tipos = TIPOS_DE_TRANSACAO;
  protected readonly mensagemDoCampo = mensagemDoCampo;

  /** null ao criar; o id da transação ao editar. */
  protected readonly id = signal<number | null>(null);
  protected readonly carregando = signal(true);
  protected readonly falhouAoCarregar = signal(false);
  protected readonly naoExiste = signal(false);
  protected readonly enviando = signal(false);
  protected readonly excluindo = signal(false);
  /** Enquanto salva ou exclui, Salvar e Excluir ficam desabilitados (sem toque duplo). */
  protected readonly ocupado = computed(() => this.enviando() || this.excluindo());
  protected readonly erro = signal<string | null>(null);
  /** A transação carregada para editar (para o aviso de fora do saldo e a categoria arquivada). */
  protected readonly original = signal<Transacao | null>(null);

  private readonly contas = signal<Conta[]>([]);
  private readonly categorias = signal<Categoria[]>([]);
  // Depois de salvar ou excluir, a saída da tela não pergunta nada.
  private concluido = false;

  private readonly campoDoValor = viewChild<ElementRef<HTMLInputElement>>('campoDoValor');

  // Os nomes dos controles são os do TransacaoRequestDTO (os erros 400 da API caem no campo certo).
  protected readonly formulario = inject(NonNullableFormBuilder).group({
    tipo: ['DESPESA' as TipoTransacao, Validators.required],
    // Formato da API, sem sinal ("1234.56"); null enquanto vazio ou inválido.
    valor: [null as string | null, Validators.required],
    descricao: ['', [Validators.required, Validators.maxLength(255)]],
    // null = "Sem categoria" (a API põe a transação nela).
    categoriaId: [null as number | null],
    contaId: [null as number | null, Validators.required],
    contaDestinoId: [null as number | null],
    data: [hojeLocal(), Validators.required],
  });

  private readonly valores = toSignal(
    this.formulario.valueChanges.pipe(
      startWith(null),
      map(() => this.formulario.getRawValue()),
    ),
    { requireSync: true },
  );
  protected readonly transferencia = computed(() => this.valores().tipo === 'TRANSFERENCIA');

  protected readonly contasEmOrdem = computed(() =>
    [...this.contas()].sort((a, b) => compararNomes(a.nome, b.nome)),
  );
  /** "Para" não oferece a conta escolhida em "De". */
  protected readonly contasDeDestino = computed(() =>
    this.contasEmOrdem().filter((conta) => conta.id !== this.valores().contaId),
  );
  protected readonly podeTransferir = computed(() => this.contas().length >= 2);

  /**
   * As categorias para escolher: as ativas, sem a "Sem categoria" (ela é a opção vazia).
   * Ao editar, entra também a categoria atual da transação, mesmo arquivada: a API deixa manter a
   * categoria arquivada de uma transação antiga, e sem ela aqui o campo ficaria vazio e a
   * transação iria, sem ninguém perceber, para a "Sem categoria".
   */
  protected readonly opcoesDeCategoria = computed(() => {
    const atual = this.original()?.categoria?.id;
    return this.categorias()
      .filter((c) => !c.semCategoria && (!c.arquivada || c.id === atual))
      .sort((a, b) => compararNomes(a.nome, b.nome));
  });

  /**
   * As contas (a de origem e, na transferência, a de destino) cujo saldo inicial é DEPOIS da data
   * escolhida: a transação não vai entrar no saldo delas. Só um aviso; salvar continua liberado.
   * As datas AAAA-MM-DD se comparam como texto.
   */
  protected readonly contasForaDoSaldo = computed(() => {
    const { data, contaId, contaDestinoId, tipo } = this.valores();
    const ids = tipo === 'TRANSFERENCIA' ? [contaId, contaDestinoId] : [contaId];
    return this.contas().filter(
      (conta) => ids.includes(conta.id) && data !== '' && data < conta.dataSaldoInicial,
    );
  });

  constructor() {
    const { tipo, contaId, contaDestinoId } = this.formulario.controls;
    // O destino só é obrigatório na transferência.
    tipo.valueChanges.pipe(takeUntilDestroyed()).subscribe((novo) => {
      contaDestinoId.setValidators(novo === 'TRANSFERENCIA' ? Validators.required : null);
      contaDestinoId.updateValueAndValidity();
    });
    // Origem e destino não podem ser a mesma conta: ao escolher em "De" a conta que estava em
    // "Para", o destino é limpo.
    contaId.valueChanges.pipe(takeUntilDestroyed()).subscribe((origem) => {
      if (origem !== null && origem === contaDestinoId.value) {
        contaDestinoId.setValue(null);
      }
    });
  }

  ngOnInit(): void {
    const parametro = this.rota.snapshot.paramMap.get('id');
    if (parametro !== null) {
      const id = Number(parametro);
      if (!Number.isInteger(id)) {
        this.naoExiste.set(true);
        this.carregando.set(false);
        return;
      }
      this.id.set(id);
    }
    this.carregar();
  }

  ngAfterViewInit(): void {
    // Ao criar, o valor já recebe o foco. No Android o teclado abre; no iPhone, o Safari só abre o
    // teclado com um toque no campo.
    this.focarNoValor();
  }

  temAlteracoesNaoSalvas(): boolean {
    return this.formulario.dirty && !this.concluido && !this.naoExiste();
  }

  confirmarSaida(): Observable<boolean> {
    return confirmarDescarte(this.dialogo);
  }

  protected aoFecharAPagina(evento: BeforeUnloadEvent): void {
    avisarAoFecharAPagina(evento, this);
  }

  protected carregar(): void {
    const id = this.id();
    this.carregando.set(true);
    this.falhouAoCarregar.set(false);
    forkJoin({
      contas: this.contasService.listar(),
      // Com as arquivadas: a categoria de uma transação antiga pode estar arquivada.
      categorias: this.categoriasService.listar(true),
      transacao: id === null ? of(null) : this.transacoesService.buscar(id),
    }).subscribe({
      next: ({ contas, categorias, transacao }) => {
        this.contas.set(contas);
        this.categorias.set(categorias);
        if (transacao) {
          this.preencherCom(transacao);
        } else {
          this.formulario.controls.contaId.setValue(this.contaInicial(contas));
        }
        this.carregando.set(false);
        this.focarNoValor();
      },
      error: (erro: unknown) => {
        this.carregando.set(false);
        if (erro instanceof ErroApi && erro.status === 404) {
          this.naoExiste.set(true);
        } else {
          this.falhouAoCarregar.set(true);
        }
      },
    });
  }

  /**
   * A conta de um lançamento novo: a do filtro da lista (quem lança a partir da lista do cartão
   * quer lançar no cartão), senão a do último lançamento, senão a primeira em ordem alfabética.
   * Uma conta que não existe mais (excluída) é ignorada.
   */
  private contaInicial(contas: Conta[]): number | null {
    const existe = (id: number | null) => id !== null && contas.some((c) => c.id === id);
    const doFiltro = Number(this.rota.snapshot.queryParamMap.get('contaId'));
    if (existe(doFiltro)) {
      return doFiltro;
    }
    const lembrada = lerContaPadrao();
    if (existe(lembrada)) {
      return lembrada;
    }
    return this.contasEmOrdem()[0]?.id ?? null;
  }

  private preencherCom(transacao: Transacao): void {
    this.original.set(transacao);
    const semCategoria = transacao.categoria === null || transacao.categoria.semCategoria;
    this.formulario.setValue({
      tipo: transacao.tipo,
      valor: String(transacao.valor),
      descricao: transacao.descricao,
      categoriaId: semCategoria ? null : transacao.categoria!.id,
      contaId: transacao.conta.id,
      contaDestinoId: transacao.contaDestino?.id ?? null,
      data: transacao.data,
    });
  }

  private focarNoValor(): void {
    if (this.id() === null) {
      // Depois do desenho da tela (o campo só existe quando o carregamento termina).
      setTimeout(() => this.campoDoValor()?.nativeElement.focus());
    }
  }

  protected salvar(): void {
    // Toque duplo: o segundo toque chega antes de a tela desabilitar o botão.
    if (this.ocupado()) {
      return;
    }
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    const dados = this.montarCorpo();
    const id = this.id();
    const pedido =
      id === null
        ? this.transacoesService.criar(dados)
        : this.transacoesService.atualizar(id, dados);

    this.enviando.set(true);
    this.erro.set(null);
    pedido.subscribe({
      next: (salva) => {
        if (id === null && salva.tipo !== 'TRANSFERENCIA') {
          guardarContaPadrao(salva.conta.id);
        }
        this.concluido = true;
        this.avisos.info('Transação salva');
        // Volta para o mês da transação salva, para a pessoa ver o que lançou.
        void this.voltarParaALista(mesDaData(salva.data));
      },
      error: (erro: unknown) => {
        this.enviando.set(false);
        this.tratarErroAoSalvar(erro);
      },
    });
  }

  /**
   * O corpo pelo tipo: a transferência vai sem categoria; receita e despesa, sem destino. Os
   * campos escondidos guardam o que foi escolhido antes (voltar ao tipo anterior não perde nada),
   * mas não vão para a API.
   */
  private montarCorpo(): DadosDaTransacao {
    const v = this.formulario.getRawValue();
    const transferencia = v.tipo === 'TRANSFERENCIA';
    return {
      descricao: v.descricao.trim(),
      // Já está no formato da API, como texto ("1234.56"): nunca passa por um número.
      valor: v.valor ?? '',
      data: v.data,
      tipo: v.tipo,
      categoriaId: transferencia ? null : v.categoriaId,
      contaId: v.contaId!,
      contaDestinoId: transferencia ? v.contaDestinoId : null,
    };
  }

  private tratarErroAoSalvar(erro: unknown): void {
    if (!(erro instanceof ErroApi)) {
      return;
    }
    if (erro.status === 404 || erro.status === 409) {
      // 404: a transação, a conta ou a categoria foi excluída em outra aba; 409: a categoria foi
      // arquivada depois que o formulário abriu. A mensagem da API diz qual, e as escolhas se
      // atualizam (a que sumiu deixa o campo vazio, para a pessoa escolher outra).
      this.recarregarEscolhas();
    }
    this.erro.set(aplicarErros(this.formulario, erro));
  }

  private recarregarEscolhas(): void {
    forkJoin({
      contas: this.contasService.listar(),
      categorias: this.categoriasService.listar(true),
    }).subscribe({
      next: ({ contas, categorias }) => {
        this.contas.set(contas);
        this.categorias.set(categorias);
        this.limparEscolhaQueSumiu();
      },
      error: () => undefined,
    });
  }

  // A conta ou a categoria escolhida não está mais nas opções: o campo fica vazio (a conta passa a
  // ser obrigatória de novo; a categoria vazia é a "Sem categoria", e a tela mostra isso).
  private limparEscolhaQueSumiu(): void {
    const { categoriaId, contaId, contaDestinoId } = this.formulario.controls;
    const contaExiste = (id: number | null) => this.contas().some((c) => c.id === id);
    if (contaId.value !== null && !contaExiste(contaId.value)) {
      contaId.setValue(null);
      contaId.markAsTouched();
    }
    if (contaDestinoId.value !== null && !contaExiste(contaDestinoId.value)) {
      contaDestinoId.setValue(null);
      contaDestinoId.markAsTouched();
    }
    if (
      categoriaId.value !== null &&
      !this.opcoesDeCategoria().some((c) => c.id === categoriaId.value)
    ) {
      categoriaId.setValue(null);
    }
  }

  protected excluir(): void {
    const id = this.id();
    const transacao = this.original();
    if (id === null || transacao === null || this.ocupado()) {
      return;
    }
    // Ocupado desde o toque: um segundo toque não abre outro diálogo nem manda outro DELETE.
    this.excluindo.set(true);
    confirmar(this.dialogo, {
      titulo: 'Excluir transação',
      mensagem: `Excluir "${transacao.descricao}"?`,
      confirmar: 'Excluir',
      cancelar: 'Cancelar',
    }).subscribe((confirmou) => {
      if (!confirmou) {
        this.excluindo.set(false);
        return;
      }
      this.transacoesService.excluir(id).subscribe({
        next: () => this.excluida('Transação excluída'),
        error: (erro: unknown) => {
          if (erro instanceof ErroApi && erro.status === 404) {
            this.excluida('Esta transação já tinha sido excluída.');
            return;
          }
          this.excluindo.set(false);
          if (erro instanceof ErroApi && !erro.falhaDoServidor) {
            this.erro.set(erro.mensagem);
          }
        },
      });
    });
  }

  private excluida(aviso: string): void {
    this.concluido = true;
    this.avisos.info(aviso);
    void this.voltarParaALista();
  }

  /** Os filtros com que a tela de origem estava, para o Cancelar e para a volta depois de salvar. */
  protected parametrosDaLista(mes?: string): Params {
    const recebidos = this.rota.snapshot.queryParamMap;
    const parametros: Params = {};
    const nomes = this.veioDoInicio ? PARAMETROS_DO_INICIO : PARAMETROS_DA_LISTA;
    for (const nome of nomes) {
      const valor = recebidos.get(nome);
      if (valor !== null) {
        parametros[nome] = valor;
      }
    }
    // No modo período (?ate=), a lista não é de um mês: volta para o mesmo período.
    if (mes !== undefined && parametros['ate'] === undefined) {
      parametros['mes'] = mes;
    }
    return parametros;
  }

  private voltarParaALista(mes?: string): Promise<boolean> {
    return this.roteador.navigate([this.telaDeVolta], {
      queryParams: this.parametrosDaLista(mes),
    });
  }
}
