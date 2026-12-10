import { Directive, ElementRef, forwardRef, inject } from '@angular/core';
import {
  AbstractControl,
  ControlValueAccessor,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  ValidationErrors,
  Validator,
} from '@angular/forms';
import { decimalParaTexto, interpretarDinheiro } from './dinheiro';

/**
 * Campo de dinheiro: <input matInput appDinheiro formControlName="saldoInicial" />.
 *
 * - Na tela, texto em pt-BR ("1.234,56"); o teclado do celular é o decimal (inputmode).
 * - No formulário, o valor no formato da API ("1234.56"), ou null se vazio ou inválido.
 * - Texto inválido deixa o controle inválido com o erro "dinheiro" (a mensagem vai para o
 *   <mat-error> pelo mensagemDoCampo).
 * - Ao sair do campo, o texto válido é reescrito no formato completo ("1234,5" → "1.234,50").
 *
 * É uma diretiva (e não um componente) para continuar sendo um <input matInput> comum dentro do
 * <mat-form-field>. Só aceita valores positivos (ver dinheiro.ts).
 */
@Directive({
  selector: 'input[appDinheiro]',
  host: {
    inputmode: 'decimal',
    autocomplete: 'off',
    '(input)': 'aoDigitar($any($event.target).value)',
    '(blur)': 'aoSair()',
  },
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DinheiroDirective), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => DinheiroDirective), multi: true },
  ],
})
export class DinheiroDirective implements ControlValueAccessor, Validator {
  private readonly campo = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;

  private valor: string | null = null;
  private erro: string | null = null;
  private avisarMudanca: (valor: string | null) => void = () => undefined;
  private avisarToque: () => void = () => undefined;

  /** O formulário mandou um valor (ao criar, ao carregar uma conta para editar, ao limpar). */
  writeValue(valor: string | number | null): void {
    this.erro = null;
    this.valor = valor === null || valor === '' ? null : String(valor);
    this.campo.value = this.valor === null ? '' : decimalParaTexto(this.valor);
  }

  registerOnChange(funcao: (valor: string | null) => void): void {
    this.avisarMudanca = funcao;
  }

  registerOnTouched(funcao: () => void): void {
    this.avisarToque = funcao;
  }

  setDisabledState(desabilitado: boolean): void {
    this.campo.disabled = desabilitado;
  }

  validate(_controle: AbstractControl): ValidationErrors | null {
    return this.erro ? { dinheiro: this.erro } : null;
  }

  protected aoDigitar(texto: string): void {
    const { valor, erro } = interpretarDinheiro(texto);
    // O erro tem que estar guardado antes de avisar o formulário: avisar dispara o validate().
    this.erro = erro;
    this.valor = valor;
    this.avisarMudanca(valor);
  }

  protected aoSair(): void {
    this.avisarToque();
    if (this.erro === null && this.valor !== null) {
      this.campo.value = decimalParaTexto(this.valor);
    }
  }
}
