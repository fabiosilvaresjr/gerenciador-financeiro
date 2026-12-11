import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Params, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { diaAnterior } from '../../compartilhado/datas';
import { confirmar } from '../../compartilhado/dialogo-de-confirmacao';
import { compararNomes } from '../../compartilhado/ordenacao';
import { AvisosService } from '../../core/erros/avisos.service';
import { ErroApi } from '../../core/erros/erro-api';
import { Conta, ContasService, rotuloDoTipo } from '../../dados/contas';

export const EXPLICACAO_CONTA_COM_TRANSACOES =
  'Contas não podem ser arquivadas. Para excluir esta conta, apague as transações dela ou ' +
  'mova-as para outra conta, na tela de Transações.';

@Component({
  selector: 'app-lista-de-contas',
  imports: [
    CurrencyPipe,
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatProgressBarModule,
  ],
  templateUrl: './lista-de-contas.html',
  styleUrl: './lista-de-contas.scss',
})
export class ListaDeContas implements OnInit {
  private readonly contasService = inject(ContasService);
  private readonly dialogo = inject(MatDialog);
  private readonly avisos = inject(AvisosService);

  private readonly contas = signal<Conta[]>([]);
  protected readonly carregando = signal(true);
  protected readonly falhou = signal(false);
  protected readonly rotuloDoTipo = rotuloDoTipo;
  // Contas com uma exclusão em andamento (do toque em Excluir até a resposta da API): o botão
  // fica desabilitado, e um segundo toque não abre outro diálogo nem manda outro DELETE.
  private readonly ocupadas = signal<ReadonlySet<number>>(new Set());

  // A API não ordena: a ordem alfabética (em português) é feita aqui.
  protected readonly contasEmOrdem = computed(() =>
    [...this.contas()].sort((a, b) => compararNomes(a.nome, b.nome)),
  );

  ngOnInit(): void {
    this.carregar();
  }

  protected carregar(): void {
    this.carregando.set(true);
    this.falhou.set(false);
    this.contasService.listar().subscribe({
      next: (contas) => {
        this.contas.set(contas);
        this.carregando.set(false);
      },
      // Sem conexão ou 5xx: o aviso geral já apareceu; aqui fica o botão "Tentar de novo".
      error: () => {
        this.falhou.set(true);
        this.carregando.set(false);
      },
    });
  }

  /** O link do aviso "fora do saldo": as transações da conta até o dia anterior ao saldo inicial. */
  protected transacoesForaDoSaldo(conta: Conta): Params {
    return { contaId: conta.id, ate: diaAnterior(conta.dataSaldoInicial) };
  }

  protected ocupada(id: number): boolean {
    return this.ocupadas().has(id);
  }

  protected excluir(conta: Conta): void {
    if (this.ocupada(conta.id)) {
      return;
    }
    this.marcar(conta.id, true);
    confirmar(this.dialogo, {
      titulo: 'Excluir conta',
      mensagem: `Excluir a conta "${conta.nome}"?`,
      confirmar: 'Excluir',
      cancelar: 'Cancelar',
    }).subscribe((confirmou) => {
      if (!confirmou) {
        this.marcar(conta.id, false);
        return;
      }
      this.contasService
        .excluir(conta.id)
        .pipe(finalize(() => this.marcar(conta.id, false)))
        .subscribe({
          next: () => {
            this.contas.update((contas) => contas.filter((c) => c.id !== conta.id));
            this.avisos.info('Conta excluída');
          },
          error: (erro: unknown) => this.tratarErroAoExcluir(erro),
        });
    });
  }

  private marcar(id: number, ocupada: boolean): void {
    this.ocupadas.update((atuais) => {
      const novas = new Set(atuais);
      if (ocupada) {
        novas.add(id);
      } else {
        novas.delete(id);
      }
      return novas;
    });
  }

  private tratarErroAoExcluir(erro: unknown): void {
    if (!(erro instanceof ErroApi)) {
      return;
    }
    if (erro.status === 409) {
      // A conta tem transações. A mensagem vem da API; a explicação diz o que fazer.
      confirmar(this.dialogo, {
        titulo: 'Não dá para excluir',
        mensagem: erro.mensagem,
        explicacao: EXPLICACAO_CONTA_COM_TRANSACOES,
        cancelar: 'Entendi',
      }).subscribe();
    } else if (erro.status === 404) {
      // Já tinha sido excluída (em outra aba, por exemplo): só atualiza a lista.
      this.avisos.info('Esta conta já não existia.');
      this.carregar();
    }
  }
}
