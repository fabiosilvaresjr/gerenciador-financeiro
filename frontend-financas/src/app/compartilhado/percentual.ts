/**
 * O percentual que a API manda (36.5, com 1 casa) como texto em português: "36,5%".
 *
 * Só texto, sem conta nem Number(): a API já arredondou. O JSON "100.0" e "0.0" chegam ao
 * JavaScript como 100 e 0 (o número perde o ",0"), por isso a casa é recolocada aqui.
 */
export function percentualEmTexto(percentual: number): string {
  const texto = String(percentual);
  const comUmaCasa = texto.includes('.') ? texto : `${texto}.0`;
  return `${comUmaCasa.replace('.', ',')}%`;
}
