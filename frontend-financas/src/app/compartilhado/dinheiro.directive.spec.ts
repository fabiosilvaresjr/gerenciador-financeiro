import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { DinheiroDirective } from './dinheiro.directive';
import { ERRO_CASAS_DECIMAIS, ERRO_SINAL_DE_MENOS } from './dinheiro';
import { mensagemDoCampo } from './mensagem-do-campo';

@Component({
  imports: [ReactiveFormsModule, DinheiroDirective],
  template: `<input appDinheiro [formControl]="valor" />`,
})
class TelaDeTeste {
  readonly valor = new FormControl<string | null>(null, Validators.required);
}

describe('DinheiroDirective', () => {
  let tela: TelaDeTeste;
  let campo: HTMLInputElement;

  beforeEach(async () => {
    const fixture = TestBed.createComponent(TelaDeTeste);
    tela = fixture.componentInstance;
    await fixture.whenStable();
    campo = fixture.nativeElement.querySelector('input');
  });

  function digitar(texto: string): void {
    campo.value = texto;
    campo.dispatchEvent(new Event('input'));
  }

  function sair(): void {
    campo.dispatchEvent(new Event('blur'));
  }

  it('abre o teclado decimal no celular', () => {
    expect(campo.getAttribute('inputmode')).toBe('decimal');
  });

  it('digitar "1.234,5" deixa "1234.50" (texto) no formulário; ao sair, mostra "1.234,50"', () => {
    digitar('1.234,5');
    expect(tela.valor.value).toBe('1234.50');
    expect(tela.valor.valid).toBe(true);
    expect(campo.value).toBe('1.234,5'); // não reescreve enquanto o usuário digita

    sair();
    expect(campo.value).toBe('1.234,50');
    expect(tela.valor.touched).toBe(true);
  });

  it('colar "R$ 1.234,56" funciona', () => {
    digitar('R$ 1.234,56');
    expect(tela.valor.value).toBe('1234.56');
    sair();
    expect(campo.value).toBe('1.234,56');
  });

  it('um valor vindo da API aparece no formato pt-BR', () => {
    tela.valor.setValue('1500.00');
    expect(campo.value).toBe('1.500,00');
    tela.valor.setValue(null);
    expect(campo.value).toBe('');
  });

  it('texto inválido: o controle fica inválido, com a mensagem, e o texto não é reescrito', () => {
    digitar('1,239');
    expect(tela.valor.value).toBeNull();
    expect(tela.valor.invalid).toBe(true);
    expect(mensagemDoCampo(tela.valor)).toBe(ERRO_CASAS_DECIMAIS);

    sair();
    expect(campo.value).toBe('1,239');
  });

  it('o sinal de menos é recusado (o "Devo" do formulário faz esse papel)', () => {
    digitar('-10');
    expect(tela.valor.invalid).toBe(true);
    expect(mensagemDoCampo(tela.valor)).toBe(ERRO_SINAL_DE_MENOS);
  });

  it('corrigir o texto tira o erro', () => {
    digitar('abc');
    expect(tela.valor.invalid).toBe(true);
    digitar('10');
    expect(tela.valor.valid).toBe(true);
    expect(tela.valor.value).toBe('10.00');
  });

  it('apagar tudo deixa null (e o "obrigatório" do formulário vale)', () => {
    digitar('10');
    digitar('');
    expect(tela.valor.value).toBeNull();
    expect(mensagemDoCampo(tela.valor)).toBe('Campo obrigatório.');
  });

  it('um valor novo vindo do formulário apaga o erro do texto antigo', () => {
    digitar('abc');
    tela.valor.setValue('5.00');
    expect(tela.valor.valid).toBe(true);
    expect(campo.value).toBe('5,00');
  });

  it('desabilitar o controle desabilita o campo', () => {
    tela.valor.disable();
    expect(campo.disabled).toBe(true);
  });
});
