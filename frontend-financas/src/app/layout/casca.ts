import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatSidenav, MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { map } from 'rxjs';
import { AutenticacaoService } from '../core/autenticacao/autenticacao.service';

/** Até esta largura, a tela é tratada como celular: o menu vira uma gaveta. */
export const LARGURA_DE_CELULAR = '(max-width: 959.98px)';

/**
 * A moldura das telas de quem está logado: barra no topo (nome do usuário e Sair) e menu lateral.
 * No computador o menu fica sempre aberto ao lado; no celular, abre por cima com o botão ☰.
 */
@Component({
  selector: 'app-casca',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatButtonModule,
    MatIconModule,
    MatListModule,
    MatSidenavModule,
    MatToolbarModule,
  ],
  templateUrl: './casca.html',
  styleUrl: './casca.scss',
})
export class Casca {
  private readonly autenticacao = inject(AutenticacaoService);

  protected readonly usuario = this.autenticacao.usuario;
  protected readonly saindo = signal(false);
  protected readonly celular = toSignal(
    inject(BreakpointObserver)
      .observe(LARGURA_DE_CELULAR)
      .pipe(map((resultado) => resultado.matches)),
    { initialValue: false },
  );

  protected fecharNoCelular(menu: MatSidenav): void {
    if (this.celular()) {
      void menu.close();
    }
  }

  protected sair(): void {
    this.saindo.set(true);
    this.autenticacao.sair().subscribe();
  }
}
