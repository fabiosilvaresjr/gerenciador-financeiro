import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import {
  avisarAoFecharAPagina,
  confirmarDescarte,
} from '../../compartilhado/alteracoes-nao-salvas';
import { ComAlteracoesNaoSalvas } from '../../compartilhado/alteracoes-nao-salvas.guard';
import { hojeLocal } from '../../compartilhado/datas';
import { DinheiroDirective } from '../../compartilhado/dinheiro.directive';
import { comSinal, separarSinal } from '../../compartilhado/dinheiro';
import { mensagemDoCampo } from '../../compartilhado/mensagem-do-campo';
import { AvisosService } from '../../core/erros/avisos.service';
import { aplicarErros } from '../../core/erros/aplicar-erros';
import { ErroApi } from '../../core/erros/erro-api';
import { Conta, ContasService, TIPOS_DE_CONTA, TipoConta } from '../../dados/contas';

/**
 * Criar (/contas/nova) e editar (/contas/:id/editar) uma conta.
 *
 * O saldo inicial é digitado sempre sem sinal (os teclados decimais de celular não têm "-"); o
 * seletor "Tenho / Devo" diz se ele é negativo, e o sinal é posto por texto ao enviar (comSinal).
 */
@Component({
  selector: 'app-formulario-de-conta',
  imports: [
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
  templateUrl: './formulario-de-conta.html',
  host: { '(window:beforeunload)': 'aoFecharAPagina($event)' },
})
export class FormularioDeConta implements OnInit, ComAlteracoesNaoSalvas {
  private readonly contasService = inject(ContasService);
  private readonly avisos = inject(AvisosService);
  private readonly roteador = inject(Router);
  private readonly rota = inject(ActivatedRoute);
  private readonly dialogo = inject(MatDialog);

  protected readonly tipos = TIPOS_DE_CONTA;
  protected readonly mensagemDoCampo = mensagemDoCampo;

  /** null ao criar; o id da conta ao editar. */
  protected readonly id = signal<number | null>(null);
  protected readonly carregando = signal(false);
  protected readonly falhouAoCarregar = signal(false);
  protected readonly naoExiste = signal(false);
  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);
  // Depois de salvar, a saída da tela não pergunta nada.
  private salva = false;

  // Os nomes dos controles são os do ContaRequestDTO (os erros 400 da API caem no campo certo),
  // mais o "devo", que só existe na tela.
  protected readonly formulario = inject(NonNullableFormBuilder).group({
    nome: ['', [Validators.required, Validators.maxLength(100)]],
    tipo: ['CORRENTE' as TipoConta, Validators.required],
    devo: [false],
    // Formato da API, sem sinal ("1500.00"); null enquanto vazio ou inválido.
    saldoInicial: [null as string | null, Validators.required],
    dataSaldoInicial: [hojeLocal(), Validators.required],
  });

  private readonly tipo = toSignal(this.formulario.controls.tipo.valueChanges, {
    initialValue: this.formulario.controls.tipo.value,
  });
  protected readonly cartao = computed(() => this.tipo() === 'CARTAO_CREDITO');

  constructor() {
    // No cartão de crédito, o padrão é "Devo" (a fatura em aberto é uma dívida). Só enquanto o
    // usuário não mexeu no seletor, e só ao criar (ao editar, vale o sinal que veio da API).
    this.formulario.controls.tipo.valueChanges.subscribe((tipo) => {
      const devo = this.formulario.controls.devo;
      if (this.id() === null && devo.pristine) {
        devo.setValue(tipo === 'CARTAO_CREDITO');
      }
    });
  }

  ngOnInit(): void {
    const parametro = this.rota.snapshot.paramMap.get('id');
    if (parametro === null) {
      return;
    }
    const id = Number(parametro);
    if (!Number.isInteger(id)) {
      this.naoExiste.set(true);
      return;
    }
    this.id.set(id);
    this.carregar();
  }

  temAlteracoesNaoSalvas(): boolean {
    return this.formulario.dirty && !this.salva && !this.naoExiste();
  }

  confirmarSaida(): Observable<boolean> {
    return confirmarDescarte(this.dialogo);
  }

  protected aoFecharAPagina(evento: BeforeUnloadEvent): void {
    avisarAoFecharAPagina(evento, this);
  }

  protected carregar(): void {
    const id = this.id();
    if (id === null) {
      return;
    }
    this.carregando.set(true);
    this.falhouAoCarregar.set(false);
    this.contasService.buscar(id).subscribe({
      next: (conta) => {
        this.preencherCom(conta);
        this.carregando.set(false);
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

  private preencherCom(conta: Conta): void {
    const { devo, valor } = separarSinal(conta.saldoInicial);
    this.formulario.setValue(
      {
        nome: conta.nome,
        tipo: conta.tipo,
        devo,
        saldoInicial: valor,
        dataSaldoInicial: conta.dataSaldoInicial,
      },
      { emitEvent: false },
    );
    // O setValue sem eventos não atualiza o signal do tipo (rótulo "Fatura em aberto").
    this.formulario.controls.tipo.setValue(conta.tipo);
  }

  protected salvar(): void {
    // Toque duplo: o segundo toque chega antes de a tela desabilitar o botão.
    if (this.enviando()) {
      return;
    }
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    const { nome, tipo, devo, saldoInicial, dataSaldoInicial } = this.formulario.getRawValue();
    const dados = {
      nome,
      tipo,
      // O valor já está no formato da API; o sinal entra por texto, nunca por conta.
      saldoInicial: comSinal(saldoInicial ?? '', devo),
      dataSaldoInicial,
    };
    const id = this.id();
    const pedido =
      id === null ? this.contasService.criar(dados) : this.contasService.atualizar(id, dados);

    this.enviando.set(true);
    this.erro.set(null);
    pedido.subscribe({
      next: () => {
        this.salva = true;
        this.avisos.info('Conta salva');
        void this.roteador.navigateByUrl('/contas');
      },
      error: (erro: unknown) => {
        this.enviando.set(false);
        if (!(erro instanceof ErroApi)) {
          return;
        }
        if (erro.status === 404) {
          this.naoExiste.set(true);
          return;
        }
        this.erro.set(aplicarErros(this.formulario, erro));
      },
    });
  }
}
