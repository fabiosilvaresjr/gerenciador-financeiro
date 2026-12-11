/**
 * Hoje no formato da API ("2026-06-15"), pelo relógio e pelo fuso do aparelho.
 *
 * Montado com ano, mês e dia LOCAIS. Nunca com toISOString(), que dá a data em UTC: às 22h em
 * Brasília (UTC-3) já é o dia seguinte em UTC, e o formulário mostraria amanhã.
 */
export function hojeLocal(agora: Date = new Date()): string {
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

/**
 * O dia anterior a uma data da API: "2026-03-01" → "2026-02-28".
 *
 * A data é montada com o construtor LOCAL (ano, mês, dia), que sabe quantos dias tem cada mês e
 * os anos bissextos. Nunca com new Date("2026-03-01"), que seria meia-noite em UTC, ou seja,
 * 21h do dia anterior em Brasília.
 */
export function diaAnterior(data: string): string {
  const [ano, mes, dia] = data.split('-').map((parte) => Number.parseInt(parte, 10));
  return hojeLocal(new Date(ano, mes - 1, dia - 1));
}
