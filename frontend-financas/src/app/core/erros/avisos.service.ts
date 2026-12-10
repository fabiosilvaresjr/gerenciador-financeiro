import { Injectable, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';

/** Avisos gerais na parte de baixo da tela (snackbar), para erros que não são de um formulário. */
@Injectable({ providedIn: 'root' })
export class AvisosService {
  private readonly snackBar = inject(MatSnackBar);

  erro(texto: string): void {
    this.snackBar.open(texto, 'Fechar', { duration: 8000 });
  }
}
