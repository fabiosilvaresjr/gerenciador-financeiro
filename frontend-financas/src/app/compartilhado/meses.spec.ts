import { ehMes, mesAnterior, mesAtual, mesDaData, proximoMes } from './meses';

describe('meses', () => {
  it.each([
    ['2026-06', '2026-05'],
    ['2026-01', '2025-12'], // virada do ano
    ['2026-10', '2026-09'],
  ])('mesAnterior(%s) = %s', (mes, esperado) => {
    expect(mesAnterior(mes)).toBe(esperado);
  });

  it.each([
    ['2026-06', '2026-07'],
    ['2026-12', '2027-01'], // virada do ano
    ['2026-09', '2026-10'],
  ])('proximoMes(%s) = %s', (mes, esperado) => {
    expect(proximoMes(mes)).toBe(esperado);
  });

  it('o mês atual é o do fuso local: 31/05 às 22h em Brasília ainda é maio', () => {
    // 2026-06-01 01:00 UTC = 2026-05-31 22:00 em Brasília.
    expect(mesAtual(new Date('2026-06-01T01:00:00Z'))).toBe('2026-05');
  });

  it('mesDaData pega o AAAA-MM', () => {
    expect(mesDaData('2026-06-15')).toBe('2026-06');
  });

  it.each([
    ['2026-06', true],
    ['2026-12', true],
    ['2026-13', false],
    ['2026-00', false],
    ['2026-6', false],
    ['junho', false],
    [null, false],
  ])('ehMes(%s) = %s', (texto, esperado) => {
    expect(ehMes(texto)).toBe(esperado);
  });
});
