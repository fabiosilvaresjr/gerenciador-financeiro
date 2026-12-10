// Atalhos para preencher e enviar formulários nos testes de tela.
import { ComponentFixture } from '@angular/core/testing';

export function preencher(fixture: ComponentFixture<unknown>, nome: string, valor: string): void {
  const campo = fixture.nativeElement.querySelector(
    `input[formControlName="${nome}"]`,
  ) as HTMLInputElement;
  campo.value = valor;
  campo.dispatchEvent(new Event('input'));
  campo.dispatchEvent(new Event('blur'));
}

export async function enviar(fixture: ComponentFixture<unknown>): Promise<void> {
  const formulario = fixture.nativeElement.querySelector('form') as HTMLFormElement;
  formulario.dispatchEvent(new Event('submit'));
  await fixture.whenStable();
}

export function texto(fixture: ComponentFixture<unknown>, seletor: string): string | null {
  const elemento = fixture.nativeElement.querySelector(seletor) as HTMLElement | null;
  return elemento ? (elemento.textContent ?? '').trim() : null;
}
