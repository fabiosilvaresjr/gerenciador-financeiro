// Ordem alfabética do português: acentos e maiúsculas não mudam a ordem ("Água" vem antes de
// "Banco"; uma comparação simples de texto poria "Água" depois de "Z").
const COMPARADOR = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

export function compararNomes(a: string, b: string): number {
  return COMPARADOR.compare(a, b);
}
