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

/**
 * O botão (ou link) com esse texto, procurado no documento inteiro: diálogos e menus do Material
 * abrem fora do componente, num "overlay" no fim do <body>.
 */
export function botao(textoDoBotao: string, raiz: ParentNode = document): HTMLElement {
  const candidatos = Array.from(raiz.querySelectorAll<HTMLElement>('button, a, [role="menuitem"]'));
  const achado = candidatos.find((b) => (b.textContent ?? '').trim() === textoDoBotao);
  if (!achado) {
    const textos = candidatos.map((b) => `"${(b.textContent ?? '').trim()}"`).join(', ');
    throw new Error(`Botão "${textoDoBotao}" não encontrado. Há: ${textos}`);
  }
  return achado;
}

/** Clica e espera a tela se atualizar. */
export async function clicar(
  fixture: ComponentFixture<unknown>,
  elemento: HTMLElement,
): Promise<void> {
  elemento.click();
  await fixture.whenStable();
}

/** O diálogo aberto (ou null). */
export function dialogo(): HTMLElement | null {
  return document.querySelector('mat-dialog-container');
}

/** Espera um diálogo abrir (com o conteúdo já desenhado) e o devolve. */
export async function esperarDialogo(fixture: ComponentFixture<unknown>): Promise<HTMLElement> {
  await vi.waitFor(() => expect(dialogo()?.textContent?.trim()).toBeTruthy());
  await fixture.whenStable();
  return dialogo()!;
}

/** Espera o diálogo aberto fechar. */
export async function esperarDialogoFechar(fixture: ComponentFixture<unknown>): Promise<void> {
  await vi.waitFor(() => expect(dialogo()).toBeNull());
  await fixture.whenStable();
}

/** Textos de todos os elementos do seletor. */
export function textos(fixture: ComponentFixture<unknown>, seletor: string): string[] {
  return Array.from(fixture.nativeElement.querySelectorAll(seletor) as NodeListOf<HTMLElement>).map(
    // Junta as quebras de linha do template, mas mantém o espaço não separável do "R$ 10,00".
    (e) => (e.textContent ?? '').replace(/[ \t\r\n]+/g, ' ').trim(),
  );
}

/** Abre o <mat-select> do campo e escolhe a opção com esse texto. */
export async function escolher(
  fixture: ComponentFixture<unknown>,
  nomeDoCampo: string,
  opcao: string,
): Promise<void> {
  await abrirSelecao(fixture, nomeDoCampo);
  const achada = opcoesAbertas().find((o) => (o.textContent ?? '').trim() === opcao);
  if (!achada) {
    throw new Error(`Opção "${opcao}" não encontrada.`);
  }
  await clicar(fixture, achada);
}

/** Abre o <mat-select> do campo (as opções aparecem no overlay). */
export async function abrirSelecao(
  fixture: ComponentFixture<unknown>,
  nomeDoCampo: string,
): Promise<void> {
  const selecao = fixture.nativeElement.querySelector(
    `mat-select[formControlName="${nomeDoCampo}"] .mat-mdc-select-trigger`,
  ) as HTMLElement;
  await clicar(fixture, selecao);
}

export function opcoesAbertas(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('mat-option'));
}
