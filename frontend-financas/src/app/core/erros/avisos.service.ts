import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

/** Avisos gerais na parte de baixo da tela (snackbar): erros que não são de um formulário e confirmações. */
@Injectable({ providedIn: 'root' })
export class AvisosService {
  private readonly snackBar = inject(MatSnackBar);

  erro(texto: string): void {
    this.snackBar.open(texto, 'Fechar', { duration: 8000 });
  }

  /** Confirmação curta de que algo deu certo ("Conta salva"). */
  info(texto: string): void {
    this.snackBar.open(texto, undefined, { duration: 3000 });
  }
}
