import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AutenticacaoService } from './autenticacao.service';
import { parametrosDeVolta } from './rota-de-volta';

/**
 * Rotas de quem está logado. Espera o /refresh feito ao abrir o app antes de decidir: com um
 * cookie válido, o F5 em /contas fica em /contas, sem passar pelo login.
 * Quem não está logado vai para o login, que depois devolve à rota pedida (?voltar=).
 */
export const autenticadoGuard: CanActivateFn = async (_rota, estado) => {
  // inject() só funciona antes do primeiro await.
  const autenticacao = inject(AutenticacaoService);
  const roteador = inject(Router);

  await autenticacao.restaurarSessao();
  if (autenticacao.autenticado()) {
    return true;
  }
  return roteador.createUrlTree(['/login'], { queryParams: parametrosDeVolta(estado.url) });
};

/** Login e cadastro: quem já está logado vai para o início. */
export const anonimoGuard: CanActivateFn = async () => {
  const autenticacao = inject(AutenticacaoService);
  const roteador = inject(Router);

  await autenticacao.restaurarSessao();
  return autenticacao.autenticado() ? roteador.createUrlTree(['/']) : true;
};
