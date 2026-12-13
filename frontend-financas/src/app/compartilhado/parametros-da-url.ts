/** Um id vindo da URL (?contaId=3): só inteiro positivo; qualquer outra coisa vira null. */
export function lerId(texto: string | null): number | null {
  const id = texto === null ? NaN : Number(texto);
  return Number.isInteger(id) && id > 0 ? id : null;
}
