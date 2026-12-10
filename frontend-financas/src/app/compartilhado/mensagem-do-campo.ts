import { AbstractControl } from '@angular/forms';

/**
 * O texto que aparece embaixo de um campo inválido (<mat-error>). O erro "api" é o que veio do
 * servidor (ver aplicarErros); os outros são das validações do próprio formulário.
 */
export function mensagemDoCampo(controle: AbstractControl): string | null {
  const erros = controle.errors;
  if (!erros) {
    return null;
  }
  if (erros['api']) {
    return erros['api'];
  }
  if (erros['dinheiro']) {
    return erros['dinheiro'];
  }
  if (erros['required']) {
    return 'Campo obrigatório.';
  }
  if (erros['minlength']) {
    return `Use pelo menos ${erros['minlength'].requiredLength} caracteres.`;
  }
  if (erros['maxlength']) {
    return `Use no máximo ${erros['maxlength'].requiredLength} caracteres.`;
  }
  if (erros['email']) {
    return 'E-mail inválido.';
  }
  return 'Valor inválido.';
}
