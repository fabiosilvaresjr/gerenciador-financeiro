import { diaAnterior, hojeLocal } from './datas';

describe('hojeLocal', () => {
  afterEach(() => vi.useRealTimers());

  it('às 22h em Brasília ainda é hoje (em UTC já seria amanhã)', () => {
    // 2026-06-15 22:00 em Brasília = 2026-06-16 01:00 UTC (os testes rodam em America/Sao_Paulo).
    const vinteDuasHoras = new Date('2026-06-16T01:00:00Z');
    expect(vinteDuasHoras.toISOString().slice(0, 10)).toBe('2026-06-16'); // o erro que evitamos
    expect(hojeLocal(vinteDuasHoras)).toBe('2026-06-15');
  });

  it('sem argumento, usa o relógio do aparelho', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-01T02:59:00Z')); // 31/12/2025 23:59 em Brasília
    expect(hojeLocal()).toBe('2025-12-31');
  });

  it('completa mês e dia com zero', () => {
    expect(hojeLocal(new Date(2026, 0, 5, 12))).toBe('2026-01-05');
  });
});

describe('diaAnterior', () => {
  it.each([
    ['2026-06-15', '2026-06-14'],
    ['2026-03-01', '2026-02-28'],
    ['2024-03-01', '2024-02-29'], // ano bissexto
    ['2026-01-01', '2025-12-31'], // virada do ano
    ['2026-05-01', '2026-04-30'],
  ])('%s → %s', (data, esperado) => {
    expect(diaAnterior(data)).toBe(esperado);
  });
});
