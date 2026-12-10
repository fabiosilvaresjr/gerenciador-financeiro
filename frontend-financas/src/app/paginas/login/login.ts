import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { mensagemDoCampo } from '../../compartilhado/mensagem-do-campo';
import { AutenticacaoService } from '../../core/autenticacao/autenticacao.service';
import { rotaDeVolta } from '../../core/autenticacao/rota-de-volta';
import { aplicarErros } from '../../core/erros/aplicar-erros';
import { ErroApi } from '../../core/erros/erro-api';

@Component({
  selector: 'app-login',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
  ],
  templateUrl: './login.html',
})
export class Login {
  private readonly autenticacao = inject(AutenticacaoService);
  private readonly roteador = inject(Router);
  private readonly rota = inject(ActivatedRoute);

  protected readonly aviso = this.autenticacao.aviso;
  protected readonly erro = signal<string | null>(null);
  protected readonly enviando = signal(false);
  protected readonly mensagemDoCampo = mensagemDoCampo;

  // Formulário reativo tipado: getRawValue() devolve { username: string; password: string }.
  protected readonly formulario = inject(NonNullableFormBuilder).group({
    username: ['', Validators.required],
    password: ['', Validators.required],
  });

  protected entrar(): void {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    this.enviando.set(true);
    this.erro.set(null);
    this.autenticacao.avisar(null);
    this.autenticacao.login(this.formulario.getRawValue()).subscribe({
      next: () => {
        const voltar = this.rota.snapshot.queryParamMap.get('voltar');
        void this.roteador.navigateByUrl(rotaDeVolta(voltar));
      },
      error: (erro: unknown) => {
        this.enviando.set(false);
        this.erro.set(erro instanceof ErroApi ? aplicarErros(this.formulario, erro) : null);
      },
    });
  }
}
