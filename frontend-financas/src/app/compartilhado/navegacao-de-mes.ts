import { DatePipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { mesAnterior, mesAtual, proximoMes } from './meses';

/**
 * "‹ junho de 2026 ›" com o botão "Mês atual" (só fora do mês atual). Usado pela lista de
 * transações e pelo Início, que guardam o mês na URL (?mes=). As setas são links para a mesma tela
 * trocando só o ?mes= (os outros parâmetros, como a conta do filtro, ficam).
 *
 * Links em vez de um evento (output()) também por tamanho: esta é a única peça do app que usaria
 * output(), e o código dele iria para o pacote inicial (+1,1 kB).
 *
 * Fica parado no topo ao rolar, logo abaixo da barra da casca: a tela que o usa define
 * `--altura-da-barra` e `--altura-do-mes` (ver lista-de-transacoes.scss).
 */
@Component({
  selector: 'app-navegacao-de-mes',
  imports: [DatePipe, MatButtonModule, MatIconModule, RouterLink],
  host: { class: 'navegacao-do-mes', role: 'navigation', 'aria-label': 'Mês' },
  template: `
    <a
      matIconButton
      [routerLink]="[]"
      [queryParams]="{ mes: anterior() }"
      queryParamsHandling="merge"
      aria-label="Mês anterior"
    >
      <mat-icon svgIcon="anterior" />
    </a>
    <h2 class="nome-do-mes">{{ mes() + '-01' | date: "MMMM 'de' y" }}</h2>
    <a
      matIconButton
      [routerLink]="[]"
      [queryParams]="{ mes: proximo() }"
      queryParamsHandling="merge"
      aria-label="Próximo mês"
    >
      <mat-icon svgIcon="proximo" />
    </a>
    @if (!noMesAtual()) {
      <a
        matButton
        class="ir-ao-mes-atual"
        [routerLink]="[]"
        [queryParams]="{ mes: atual() }"
        queryParamsHandling="merge"
        >Mês atual</a
      >
    }
  `,
  styles: `
    :host {
      position: sticky;
      top: var(--altura-da-barra, 64px);
      z-index: 1;
      display: flex;
      align-items: center;
      gap: 4px;
      height: var(--altura-do-mes, 48px);
      background: var(--mat-sys-surface);
    }

    .nome-do-mes {
      margin: 0;
      min-width: 10ch;
      text-align: center;
      font: var(--mat-sys-title-medium);
    }

    .nome-do-mes::first-letter {
      text-transform: uppercase;
    }

    .ir-ao-mes-atual {
      margin-left: auto;
    }
  `,
})
export class NavegacaoDeMes {
  /** AAAA-MM */
  readonly mes = input.required<string>();
  protected readonly anterior = computed(() => mesAnterior(this.mes()));
  protected readonly proximo = computed(() => proximoMes(this.mes()));
  // mesAtual() lê o relógio a cada chamada: não vale guardar num computed.
  protected atual(): string {
    return mesAtual();
  }
  protected noMesAtual(): boolean {
    return this.mes() === mesAtual();
  }
}
