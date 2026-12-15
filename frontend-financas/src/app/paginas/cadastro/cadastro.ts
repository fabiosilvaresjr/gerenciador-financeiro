import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';
import { mensagemDoCampo } from '../../compartilhado/mensagem-do-campo';
import { senhaCabeNoBcrypt } from '../../compartilhado/senha';
import {
  AVISO_CADASTRO_FEITO,
  AutenticacaoService,
} from '../../core/autenticacao/autenticacao.service';
import { aplicarErros } from '../../core/erros/aplicar-erros';
import { ErroApi } from '../../core/erros/erro-api';

@Component({
  selector: 'app-cadastro',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
  ],
  templateUrl: './cadastro.html',
})
export class Cadastro {
  private readonly autenticacao = inject(AutenticacaoService);
  private readonly roteador = inject(Router);

  protected readonly erro = signal<string | null>(null);
  protected readonly enviando = signal(false);
  protected readonly mensagemDoCampo = mensagemDoCampo;

  // Os mesmos limites do RegisterRequestDTO da API. A API confere de novo (e manda os erros em
  // "campos"); aqui é só para o usuário saber antes de enviar.
  protected readonly formulario = inject(NonNullableFormBuilder).group({
    username: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(50)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(100)]],
    // Senha: mínimo em caracteres, máximo em bytes (o limite do BCrypt; ver compartilhado/senha.ts).
    password: ['', [Validators.required, Validators.minLength(6), senhaCabeNoBcrypt]],
  });

  protected cadastrar(): void {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    this.enviando.set(true);
    this.erro.set(null);
    this.autenticacao.cadastrar(this.formulario.getRawValue()).subscribe({
      next: () => {
        // Não entra direto (decisão de 2026-12-09): vai para o login com o recado.
        this.autenticacao.avisar(AVISO_CADASTRO_FEITO);
        void this.roteador.navigate(['/login']);
      },
      error: (erro: unknown) => {
        this.enviando.set(false);
        this.erro.set(erro instanceof ErroApi ? aplicarErros(this.formulario, erro) : null);
      },
    });
  }
}
