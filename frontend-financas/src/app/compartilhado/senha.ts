import { AbstractControl, ValidationErrors } from '@angular/forms';

/**
 * O BCrypt da API só usa os primeiros 72 BYTES da senha (UTF-8), e a API recusa senhas maiores
 * (RegraDaSenha no back). Letra com acento ou "ç" ocupa 2 bytes (emoji, 4), então o limite não é de
 * 72 caracteres: o Validators.maxLength(72) deixaria passar 37 "ç" (74 bytes).
 */
export const MAXIMO_DE_BYTES_DA_SENHA = 72;

export function senhaCabeNoBcrypt(controle: AbstractControl<string>): ValidationErrors | null {
  const bytes = new TextEncoder().encode(controle.value ?? '').length;
  return bytes > MAXIMO_DE_BYTES_DA_SENHA
    ? { maximoDeBytes: { maximo: MAXIMO_DE_BYTES_DA_SENHA, atual: bytes } }
    : null;
}
