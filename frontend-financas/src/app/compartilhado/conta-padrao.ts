/**
 * A conta escolhida no último lançamento de receita ou despesa, para o próximo já começar nela.
 *
 * Fica no localStorage do aparelho e guarda SÓ o id da conta: é uma preferência, não um dado
 * sensível (o token nunca vai para o storage; ver AutenticacaoService). Como é por aparelho, cada
 * pessoa da casa tem a sua, mesmo usando o mesmo login.
 *
 * O storage pode não existir ou recusar acesso (navegação privada, armazenamento cheio ou
 * bloqueado): nesse caso, a preferência simplesmente não é lembrada.
 */
export const CHAVE_CONTA_PADRAO = 'financas.contaPadrao';

export function lerContaPadrao(): number | null {
  try {
    const texto = localStorage.getItem(CHAVE_CONTA_PADRAO);
    const id = texto === null ? NaN : Number.parseInt(texto, 10);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

export function guardarContaPadrao(id: number): void {
  try {
    localStorage.setItem(CHAVE_CONTA_PADRAO, String(id));
  } catch {
    // Sem storage: fica sem lembrar.
  }
}
