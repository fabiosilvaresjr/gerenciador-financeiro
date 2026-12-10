import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, of, switchMap, throwError } from 'rxjs';
import { AutenticacaoService, URL_AUTENTICACAO } from './autenticacao.service';

/**
 * Põe o access token nas chamadas à API e, quando a API responde 401 (token vencido), renova o
 * token e repete a requisição.
 *
 * - Só para /api/..., e nunca para /api/auth/... (login, cadastro, refresh, logout): um 401 do
 *   login é senha errada, e um 401 do próprio /refresh não pode disparar outro /refresh.
 * - Várias requisições com 401 ao mesmo tempo esperam a MESMA renovação (AutenticacaoService.renovar).
 * - 401 atrasado: se a requisição saiu com um token que já foi trocado (outra renovação terminou
 *   enquanto ela viajava), só repete com o token atual, sem renovar de novo.
 * - A repetição vai direto para o próximo passo (proximo), sem passar de novo por este
 *   interceptor: não há como entrar em laço. Se a repetição também der 401, a sessão é encerrada.
 */
export const autenticacaoInterceptor: HttpInterceptorFn = (requisicao, proximo) => {
  if (!requisicao.url.startsWith('/api/') || requisicao.url.startsWith(URL_AUTENTICACAO)) {
    return proximo(requisicao);
  }
  const autenticacao = inject(AutenticacaoService);
  const tokenUsado = autenticacao.token();

  return proximo(comToken(requisicao, tokenUsado)).pipe(
    catchError((erro: unknown) => {
      if (!(erro instanceof HttpErrorResponse) || erro.status !== 401) {
        return throwError(() => erro);
      }
      const tokenAtual = autenticacao.token();
      const tokenParaRepetir =
        tokenAtual !== null && tokenAtual !== tokenUsado ? of(tokenAtual) : autenticacao.renovar();

      return tokenParaRepetir.pipe(
        switchMap((token) => proximo(comToken(requisicao, token))),
        catchError((erroDaRepeticao: unknown) => {
          if (erroDaRepeticao instanceof HttpErrorResponse && erroDaRepeticao.status === 401) {
            autenticacao.sessaoExpirada();
          }
          return throwError(() => erroDaRepeticao);
        }),
      );
    }),
  );
};

function comToken(requisicao: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  return token
    ? requisicao.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : requisicao;
}
