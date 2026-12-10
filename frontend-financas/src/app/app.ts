import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/** Componente raiz: só mostra a rota atual (login, cadastro ou a casca de quem está logado). */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: '<router-outlet />',
})
export class App {}
