import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { mensagemDoCampo } from '../../compartilhado/mensagem-do-campo';
import { aplicarErros } from '../../core/erros/aplicar-erros';
import { ErroApi } from '../../core/erros/erro-api';
import { Categoria, CategoriasService } from '../../dados/categorias';

/** O que o diálogo devolve ao fechar: a categoria salva, ou o aviso de que ela não existe mais. */
export type ResultadoDoDialogo = Categoria | 'nao-existe' | undefined;

/**
 * Criar ou renomear uma categoria (um campo só, por isso num diálogo). O próprio diálogo chama a
 * API: com erro (400, 409), ele continua aberto mostrando a mensagem.
 */
@Component({
  selector: 'app-dialogo-de-categoria',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ categoria ? 'Renomear categoria' : 'Nova categoria' }}</h2>
    <form [formGroup]="formulario" (ngSubmit)="salvar()" novalidate>
      <mat-dialog-content>
        @if (enviando()) {
          <mat-progress-bar mode="indeterminate" />
        }
        @if (erro(); as texto) {
          <p class="recado recado-de-erro" role="alert">{{ texto }}</p>
        }
        <mat-form-field class="campo-largo">
          <mat-label>Nome</mat-label>
          <input matInput formControlName="nome" maxlength="100" autocomplete="off" />
          <mat-error>{{ mensagemDoCampo(formulario.controls.nome) }}</mat-error>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button matButton type="button" mat-dialog-close>Cancelar</button>
        <button matButton="filled" type="submit" [disabled]="enviando()">Salvar</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .campo-largo {
      width: 100%;
      margin-top: 8px;
    }
  `,
})
export class DialogoDeCategoria {
  private readonly categoriasService = inject(CategoriasService);
  private readonly referencia =
    inject<MatDialogRef<DialogoDeCategoria, ResultadoDoDialogo>>(MatDialogRef);

  /** null ao criar; a categoria ao renomear. */
  protected readonly categoria = inject<Categoria | null>(MAT_DIALOG_DATA);
  protected readonly enviando = signal(false);
  protected readonly erro = signal<string | null>(null);
  protected readonly mensagemDoCampo = mensagemDoCampo;

  // "nome", como no CategoriaRequestDTO (o 400 da API cai embaixo do campo).
  protected readonly formulario = inject(NonNullableFormBuilder).group({
    nome: [this.categoria?.nome ?? '', [Validators.required, Validators.maxLength(100)]],
  });

  protected salvar(): void {
    // Toque duplo: o segundo toque chega antes de a tela desabilitar o botão.
    if (this.enviando()) {
      return;
    }
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    const { nome } = this.formulario.getRawValue();
    const pedido = this.categoria
      ? this.categoriasService.renomear(this.categoria.id, nome)
      : this.categoriasService.criar(nome);

    this.enviando.set(true);
    this.erro.set(null);
    pedido.subscribe({
      next: (salva) => this.referencia.close(salva),
      error: (erro: unknown) => {
        this.enviando.set(false);
        if (!(erro instanceof ErroApi)) {
          return;
        }
        if (erro.status === 404) {
          // Excluída em outra aba: fecha, e a lista se atualiza.
          this.referencia.close('nao-existe');
          return;
        }
        this.erro.set(aplicarErros(this.formulario, erro));
      },
    });
  }
}
