import {
  ERRO_CASAS_DECIMAIS,
  ERRO_DIGITOS_DEMAIS,
  ERRO_FORMATO,
  ERRO_PONTO_NOS_CENTAVOS,
  ERRO_SINAL_DE_MENOS,
  comSinal,
  decimalParaTexto,
  interpretarDinheiro,
  separarSinal,
} from './dinheiro';

describe('interpretarDinheiro (texto pt-BR → formato da API, só com texto)', () => {
  it.each([
    ['0', '0.00'],
    ['0,5', '0.50'],
    ['1234', '1234.00'],
    ['1234,5', '1234.50'],
    ['1234,56', '1234.56'],
    ['1.234', '1234.00'], // ponto com 3 dígitos depois = milhar
    ['1.234,56', '1234.56'],
    ['1.234.567,89', '1234567.89'],
    ['007,10', '7.10'],
    ['  12,30  ', '12.30'],
    ['R$ 1.234,56', '1234.56'], // colado de um extrato
    ['R$1.234,56', '1234.56'],
    ['R$ 1.234,56', '1234.56'], // espaço não separável, como o Intl formata
    ['r$ 10', '10.00'],
    ['1 234,56', '1234.56'],
    ['9.999.999.999.999,99', '9999999999999.99'], // o maior valor da coluna NUMERIC(15,2)
    ['0,00', '0.00'],
  ])('"%s" → "%s"', (texto, esperado) => {
    expect(interpretarDinheiro(texto)).toEqual({ valor: esperado, erro: null });
  });

  it.each(['', '   ', 'R$', 'R$ '])('"%s" (vazio) → null, sem erro', (texto) => {
    expect(interpretarDinheiro(texto)).toEqual({ valor: null, erro: null });
  });

  it.each([
    ['-10', ERRO_SINAL_DE_MENOS],
    ['-0,00', ERRO_SINAL_DE_MENOS], // nunca vira "-0.00"
    ['R$ -1.234,56', ERRO_SINAL_DE_MENOS],
    ['1,239', ERRO_CASAS_DECIMAIS],
    ['1.234,567', ERRO_CASAS_DECIMAIS],
    ['1.5', ERRO_PONTO_NOS_CENTAVOS], // em pt-BR seria ambíguo
    ['10.50', ERRO_PONTO_NOS_CENTAVOS],
    ['99.999.999.999.999', ERRO_DIGITOS_DEMAIS], // 14 dígitos antes da vírgula
    ['10000000000000,00', ERRO_DIGITOS_DEMAIS],
    ['abc', ERRO_FORMATO],
    ['1,2,3', ERRO_FORMATO],
    ['12.34.56', ERRO_FORMATO], // grupo de milhar com 2 dígitos
    ['1.2345', ERRO_FORMATO],
    [',50', ERRO_FORMATO],
    ['1,', ERRO_FORMATO],
    ['1e3', ERRO_FORMATO],
    ['US$ 10', ERRO_FORMATO],
  ])('"%s" → erro "%s"', (texto, erro) => {
    expect(interpretarDinheiro(texto)).toEqual({ valor: null, erro });
  });
});

describe('decimalParaTexto (valor da API → texto pt-BR)', () => {
  it.each([
    [0, '0,00'],
    [1500, '1.500,00'],
    [-1500, '-1.500,00'],
    [1234.5, '1.234,50'],
    [0.1, '0,10'],
    [-0.05, '-0,05'],
    ['1234.56', '1.234,56'],
    ['-1500.00', '-1.500,00'],
    ['9999999999999.99', '9.999.999.999.999,99'],
    [9999999999999.99, '9.999.999.999.999,99'],
    [123456789, '123.456.789,00'],
  ])('%s → "%s"', (valor, esperado) => {
    expect(decimalParaTexto(valor)).toBe(esperado);
  });
});

describe('separarSinal e comSinal (seletor "Tenho / Devo")', () => {
  it.each([
    [-1500, true, '1500.00'],
    [1500, false, '1500.00'],
    ['-1234.5', true, '1234.50'],
    [0, false, '0.00'],
    ['-0.00', false, '0.00'], // zero é sempre "Tenho"
  ])('separarSinal(%s) → devo=%s, "%s"', (valor, devo, semSinal) => {
    expect(separarSinal(valor)).toEqual({ devo, valor: semSinal });
  });

  it.each([
    ['1500.00', true, '-1500.00'],
    ['1500.00', false, '1500.00'],
    ['0.00', true, '0.00'], // nunca "-0.00"
    ['0.00', false, '0.00'],
    ['0.01', true, '-0.01'],
  ])('comSinal("%s", devo=%s) → "%s"', (valor, devo, esperado) => {
    expect(comSinal(valor, devo)).toBe(esperado);
  });

  it('ida e volta: o valor da API volta igual depois de separar e juntar o sinal', () => {
    for (const valor of ['-1500.00', '1500.00', '-0.01', '9999999999999.99']) {
      const { devo, valor: semSinal } = separarSinal(valor);
      expect(comSinal(semSinal, devo)).toBe(valor);
    }
  });
});
