import { Component, inject } from '@angular/core';
import { AutenticacaoService } from '../../core/autenticacao/autenticacao.service';

/** Tela inicial provisória: o Dashboard (item 15) vai ocupar este lugar. */
@Component({
  selector: 'app-inicio',
  template: `
    <h1>Olá, {{ usuario()?.username }}!</h1>
    <p>Em breve aqui: contas, categorias, transações e o resumo do mês.</p>
  `,
})
export class Inicio {
  protected readonly usuario = inject(AutenticacaoService).usuario;
}
