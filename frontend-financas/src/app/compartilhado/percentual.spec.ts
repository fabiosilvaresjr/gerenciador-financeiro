import { percentualEmTexto } from './percentual';

describe('percentualEmTexto', () => {
  it.each([
    [36.5, '36,5%'],
    [33.3, '33,3%'],
    [6.3, '6,3%'],
    [0.1, '0,1%'],
    // O JSON "100.0" e "0.0" chegam como 100 e 0: a casa decimal volta como texto.
    [100, '100,0%'],
    [25, '25,0%'],
    [0, '0,0%'],
  ])('%s → "%s"', (percentual, esperado) => {
    expect(percentualEmTexto(percentual)).toBe(esperado);
  });
});
