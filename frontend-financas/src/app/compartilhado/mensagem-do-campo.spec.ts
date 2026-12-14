import { FormControl, Validators } from '@angular/forms';
import { mensagemDoCampo } from './mensagem-do-campo';
import { senhaCabeNoBcrypt } from './senha';

describe('mensagemDoCampo', () => {
  it('sem erro: null', () => {
    expect(mensagemDoCampo(new FormControl('ana'))).toBeNull();
  });

  it('o erro que veio da API tem prioridade', () => {
    const campo = new FormControl('', Validators.required);
    campo.setErrors({ required: true, api: 'O username é obrigatório' });
    expect(mensagemDoCampo(campo)).toBe('O username é obrigatório');
  });

  it('mensagens das validações do formulário', () => {
    expect(mensagemDoCampo(new FormControl('', Validators.required))).toBe('Campo obrigatório.');
    expect(mensagemDoCampo(new FormControl('ab', Validators.minLength(3)))).toBe(
      'Use pelo menos 3 caracteres.',
    );
    expect(mensagemDoCampo(new FormControl('abcd', Validators.maxLength(3)))).toBe(
      'Use no máximo 3 caracteres.',
    );
    expect(mensagemDoCampo(new FormControl('ç'.repeat(37), senhaCabeNoBcrypt))).toBe(
      'Use no máximo 72 caracteres (letras com acento contam como 2).',
    );
    expect(mensagemDoCampo(new FormControl('ana@', Validators.email))).toBe('E-mail inválido.');
    expect(mensagemDoCampo(new FormControl('x', Validators.pattern(/\d/)))).toBe('Valor inválido.');
  });
});
