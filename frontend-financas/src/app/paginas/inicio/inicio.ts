import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { AutenticacaoService } from '../../core/autenticacao/autenticacao.service';

/**
 * Tela inicial provisória: o Dashboard (item 15) vai ocupar este lugar. Até lá, leva direto ao
 * uso do dia a dia (lançar um gasto e ver o mês).
 */
@Component({
  selector: 'app-inicio',
  imports: [MatButtonModule, RouterLink],
  template: `
    <h1>Olá, {{ usuario()?.username }}!</h1>
    <div class="atalhos">
      <a matButton="filled" routerLink="/transacoes/nova">Lançar transação</a>
      <a matButton="outlined" routerLink="/transacoes">Ver as transações do mês</a>
    </div>
  `,
  styles: `
    .atalhos {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
    }
  `,
})
export class Inicio {
  protected readonly usuario = inject(AutenticacaoService).usuario;
}
