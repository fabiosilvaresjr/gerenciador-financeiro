import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { Observable, map } from 'rxjs';

export interface DadosDaConfirmacao {
  titulo: string;
  mensagem: string;
  /** Texto extra, menor, embaixo da mensagem (ex.: o que fazer em vez de excluir). */
  explicacao?: string;
  /** Botão principal. Sem ele, o diálogo é só um aviso com o botão de fechar. */
  confirmar?: string;
  /** Botão de fechar sem confirmar. */
  cancelar: string;
}

/**
 * Diálogo genérico: confirmação ("Excluir a conta Nubank?") ou aviso com uma ação opcional
 * (o 409 da categoria com transações oferece "Arquivar").
 */
@Component({
  selector: 'app-dialogo-de-confirmacao',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ dados.titulo }}</h2>
    <mat-dialog-content>
      <p class="mensagem">{{ dados.mensagem }}</p>
      @if (dados.explicacao) {
        <p class="explicacao">{{ dados.explicacao }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" [mat-dialog-close]="false">{{ dados.cancelar }}</button>
      @if (dados.confirmar) {
        <button matButton="filled" type="button" [mat-dialog-close]="true">
          {{ dados.confirmar }}
        </button>
      }
    </mat-dialog-actions>
  `,
  styles: `
    .explicacao {
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-body-medium);
    }
  `,
})
export class DialogoDeConfirmacao {
  protected readonly dados = inject<DadosDaConfirmacao>(MAT_DIALOG_DATA);
}

/** Abre o diálogo e devolve true se o usuário clicou no botão principal. */
export function confirmar(dialogo: MatDialog, dados: DadosDaConfirmacao): Observable<boolean> {
  return dialogo
    .open(DialogoDeConfirmacao, { data: dados, width: '440px', maxWidth: 'calc(100vw - 32px)' })
    .afterClosed()
    .pipe(map((resposta) => resposta === true));
}
