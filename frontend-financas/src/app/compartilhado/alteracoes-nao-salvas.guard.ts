import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { Observable } from 'rxjs';
import { AutenticacaoService } from '../core/autenticacao/autenticacao.service';

/** Telas com formulário que avisam antes de perder o que foi digitado. */
export interface ComAlteracoesNaoSalvas {
  /** true quando há algo digitado que ainda não foi salvo. */
  temAlteracoesNaoSalvas(): boolean;
  /** Pergunta se é para descartar (true = pode sair). Ver confirmarDescarte(). */
  confirmarSaida(): Observable<boolean>;
}

/**
 * Antes de sair da tela por um link, pelo menu ou pelo voltar do navegador: se há alterações não
 * salvas, a tela pergunta se é para descartá-las.
 *
 * Não pergunta quando a sessão acabou (expirou, ou o usuário saiu em outra aba): a ida ao login
 * não pode ficar presa num diálogo, que deixaria a pessoa num formulário sem sessão.
 *
 * Este arquivo fica separado do diálogo de propósito: as rotas (e este guard) são carregadas
 * quando o app abre, e o diálogo do Material só deve ser baixado com as telas que o usam.
 */
export const alteracoesNaoSalvasGuard: CanDeactivateFn<ComAlteracoesNaoSalvas> = (tela) => {
  const autenticacao = inject(AutenticacaoService);
  if (!tela.temAlteracoesNaoSalvas() || !autenticacao.autenticado()) {
    return true;
  }
  return tela.confirmarSaida();
};
