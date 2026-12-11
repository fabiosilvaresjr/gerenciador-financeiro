import { hojeLocal } from './datas';

/**
 * Meses no formato da API ("2026-06"), calculados só com o ano e o mês inteiros: nada de Date,
 * que poderia mudar de mês por causa do fuso (meia-noite UTC ainda é o dia anterior em Brasília).
 */

const FORMATO_DO_MES = /^\d{4}-(0[1-9]|1[0-2])$/;

/** O mês de hoje, pelo relógio e pelo fuso do aparelho. */
export function mesAtual(agora: Date = new Date()): string {
  return hojeLocal(agora).slice(0, 7);
}

/** "2026-06" é um mês válido? (para o ?mes= digitado na URL) */
export function ehMes(texto: string | null): texto is string {
  return texto !== null && FORMATO_DO_MES.test(texto);
}

/** O mês de uma data da API: "2026-06-15" → "2026-06". */
export function mesDaData(data: string): string {
  return data.slice(0, 7);
}

/** "2026-01" → "2025-12". */
export function mesAnterior(mes: string): string {
  return somarMeses(mes, -1);
}

/** "2026-12" → "2027-01". */
export function proximoMes(mes: string): string {
  return somarMeses(mes, 1);
}

function somarMeses(mes: string, quantos: number): string {
  const [ano, numero] = mes.split('-').map((parte) => Number.parseInt(parte, 10));
  // Meses contados a partir de zero: janeiro de 2026 = 2026 * 12 + 0.
  const total = ano * 12 + (numero - 1) + quantos;
  const novoAno = Math.floor(total / 12);
  const novoMes = (total % 12) + 1;
  return `${novoAno}-${String(novoMes).padStart(2, '0')}`;
}
