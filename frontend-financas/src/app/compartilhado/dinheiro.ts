/**
 * Conversões de dinheiro feitas SÓ COM TEXTO, sem Number()/parseFloat: o valor nunca passa por um
 * número de ponto flutuante no caminho entre o que o usuário digita e o que vai para a API.
 *
 * Dois formatos:
 * - o do usuário (pt-BR): "1.234,56" (ponto de milhar opcional, vírgula para os centavos);
 * - o da API: "1234.56" (sem milhar, ponto para os centavos, sempre 2 casas), enviado como texto
 *   no JSON (a API aceita e converte para BigDecimal).
 *
 * Os valores digitados são sempre positivos: os teclados decimais de celular (o do iPhone, por
 * exemplo) não têm o sinal de menos. Quando o valor pode ser negativo (saldo inicial), a tela tem
 * um seletor "Tenho / Devo", e o sinal é posto por texto em comSinal().
 */

/** Limite da coluna NUMERIC(15,2) da API: 13 dígitos antes da vírgula. */
export const MAXIMO_DE_DIGITOS_INTEIROS = 13;

export const ERRO_SINAL_DE_MENOS = 'Digite o valor sem o sinal de menos.';
export const ERRO_CASAS_DECIMAIS = 'Use no máximo 2 casas decimais.';
export const ERRO_PONTO_NOS_CENTAVOS = 'Use vírgula para os centavos (ex.: 1.234,56).';
export const ERRO_DIGITOS_DEMAIS = `Use no máximo ${MAXIMO_DE_DIGITOS_INTEIROS} dígitos antes da vírgula.`;
export const ERRO_FORMATO = 'Valor inválido. Use o formato 1.234,56.';

/** O resultado de interpretar o que o usuário digitou: o valor no formato da API ou o erro. */
export interface DinheiroInterpretado {
  /** "1234.56"; null se o campo está vazio ou o texto é inválido. */
  valor: string | null;
  /** Mensagem para o usuário; null se o texto é válido (ou vazio). */
  erro: string | null;
}

// Inteiros com ponto de milhar em grupos de 3 ("1.234.567") ou sem ponto ("1234567"),
// e centavos opcionais com 1 ou 2 casas depois da vírgula.
const FORMATO_PT_BR = /^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/;

/**
 * "1.234,5" → "1234.50"; "R$ 1.234,56" (colado de outro lugar) → "1234.56"; "" → null.
 * Recusa sinal de menos (inclusive "-0,00"), mais de 2 casas, ponto como separador dos centavos
 * ("1.5" seria ambíguo em pt-BR) e mais de 13 dígitos antes da vírgula.
 */
export function interpretarDinheiro(texto: string): DinheiroInterpretado {
  // Aceita "R$" no começo e espaços em qualquer lugar (inclusive o espaço não separável que o
  // próprio Intl põe depois do "R$"), para colar valores de extratos e de outras telas.
  const limpo = texto.trim().replace(/^R\$/i, '').replace(/\s/g, '');

  if (limpo === '') {
    return { valor: null, erro: null };
  }
  if (limpo.includes('-')) {
    return { valor: null, erro: ERRO_SINAL_DE_MENOS };
  }
  if (!FORMATO_PT_BR.test(limpo)) {
    return { valor: null, erro: motivoDoFormatoInvalido(limpo) };
  }

  const [parteInteira, centavos = ''] = limpo.split(',');
  const inteiros = parteInteira.replace(/\./g, '').replace(/^0+(?=\d)/, '');
  if (inteiros.length > MAXIMO_DE_DIGITOS_INTEIROS) {
    return { valor: null, erro: ERRO_DIGITOS_DEMAIS };
  }
  return { valor: `${inteiros}.${centavos.padEnd(2, '0')}`, erro: null };
}

function motivoDoFormatoInvalido(texto: string): string {
  if (/,\d{3,}$/.test(texto)) {
    return ERRO_CASAS_DECIMAIS;
  }
  if (/^\d+\.\d{1,2}$/.test(texto)) {
    return ERRO_PONTO_NOS_CENTAVOS;
  }
  return ERRO_FORMATO;
}

/**
 * Valor da API (número do JSON ou texto) → texto pt-BR: -1500 → "-1.500,00"; "1234.5" → "1.234,50".
 *
 * Um número que veio da API (no máximo 15 dígitos) vira o texto exato com String(); daí em diante
 * só há manipulação de texto.
 */
export function decimalParaTexto(valor: number | string): string {
  const { negativo, inteiros, centavos } = partes(valor);
  const comMilhar = inteiros.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negativo ? '-' : ''}${comMilhar},${centavos}`;
}

/**
 * Separa o sinal de um valor da API para o seletor "Tenho / Devo": -1500 → devo, "1500.00".
 * Zero é sempre "Tenho".
 */
export function separarSinal(valor: number | string): { devo: boolean; valor: string } {
  const { negativo, inteiros, centavos } = partes(valor);
  const semSinal = `${inteiros}.${centavos}`;
  return { devo: negativo && !ehZero(semSinal), valor: semSinal };
}

/**
 * Junta o seletor "Tenho / Devo" com o valor digitado, por texto: ("1500.00", devo) → "-1500.00".
 * Zero nunca ganha sinal: ("0.00", devo) → "0.00" (nunca "-0.00").
 */
export function comSinal(valor: string, devo: boolean): string {
  return devo && !ehZero(valor) ? `-${valor}` : valor;
}

function ehZero(valor: string): boolean {
  return /^0*\.?0*$/.test(valor);
}

function partes(valor: number | string): { negativo: boolean; inteiros: string; centavos: string } {
  const texto = String(valor).trim();
  const negativo = texto.startsWith('-');
  const [inteiros, decimais = ''] = (negativo ? texto.slice(1) : texto).split('.');
  return {
    negativo,
    inteiros: inteiros.replace(/^0+(?=\d)/, '') || '0',
    centavos: decimais.padEnd(2, '0').slice(0, 2),
  };
}
