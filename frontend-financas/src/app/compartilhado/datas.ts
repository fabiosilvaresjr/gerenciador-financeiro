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
