import { CurrencyPipe, DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideLocalePtBr } from './locale';

// O Intl põe um espaço não separável (U+00A0) entre "R$" e o número, não um espaço comum.
const NBSP = ' ';

describe('formatação pt-BR', () => {
  let moeda: CurrencyPipe;
  let data: DatePipe;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideLocalePtBr(), CurrencyPipe, DatePipe] });
    moeda = TestBed.inject(CurrencyPipe);
    data = TestBed.inject(DatePipe);
  });

  it('moeda em real, com vírgula decimal e ponto de milhar', () => {
    expect(moeda.transform(1234.56)).toBe(`R$${NBSP}1.234,56`);
    expect(moeda.transform(0)).toBe(`R$${NBSP}0,00`);
    expect(moeda.transform(-1500)).toBe(`-R$${NBSP}1.500,00`);
    // O maior valor da coluna NUMERIC(15,2) aparece sem perder centavos.
    expect(moeda.transform(9999999999999.99)).toBe(`R$${NBSP}9.999.999.999.999,99`);
  });

  it('data da API (AAAA-MM-DD) em dd/MM/aaaa, sem voltar um dia', () => {
    expect(data.transform('2026-06-15')).toBe('15/06/2026');
    expect(data.transform('2026-01-01', "d 'de' MMMM 'de' y")).toBe('1 de janeiro de 2026');
  });

  it('os testes rodam no fuso de Brasília (onde new Date("2026-06-15") cai no dia 14)', () => {
    // Confere a armadilha que o DatePipe evita: new Date('AAAA-MM-DD') é meia-noite em UTC, que em
    // Brasília ainda é o dia anterior. Se este teste falhar, o TZ=America/Sao_Paulo do script de
    // teste se perdeu e os testes de data deixaram de pegar esse erro.
    expect(new Date('2026-06-15').getDate()).toBe(14);
  });
});
