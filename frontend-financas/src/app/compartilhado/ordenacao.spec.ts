import { compararNomes } from './ordenacao';

describe('compararNomes', () => {
  it('ordena como em português: acentos e maiúsculas não jogam o nome para o fim', () => {
    const nomes = ['Zebra', 'banco', 'Água', 'Alimentação', 'Éden', 'conta 10', 'conta 2'];
    expect([...nomes].sort(compararNomes)).toEqual([
      'Água',
      'Alimentação',
      'banco',
      'conta 2',
      'conta 10',
      'Éden',
      'Zebra',
    ]);
  });
});
