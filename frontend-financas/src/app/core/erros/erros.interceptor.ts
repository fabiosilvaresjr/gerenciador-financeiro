import { HttpContextToken, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AvisosService } from './avisos.service';
import { ErroApi } from './erro-api';

/**
 * Marca de uma requisição: mostrar ou não o aviso geral quando ela falhar por falta de conexão ou
 * erro no servidor. Padrão: mostrar. O refresh e o logout desligam (cuidam do próprio erro).
 */
export const AVISO_GLOBAL = new HttpContextToken<boolean>(() => true);

/**
 * A camada única de erros da API.
 *
 * Fica por fora do interceptor de autenticação (é o primeiro da lista em app.config.ts), então só
 * vê o resultado final: um 401 que se resolveu com a renovação do token nunca chega aqui.
 *
 * - Todo erro HTTP vira um ErroApi (as telas nunca leem HttpErrorResponse).
 * - Sem conexão e 5xx: mostra um aviso geral (snackbar) com uma mensagem nossa.
 * - 400, 404, 409...: seguem para a tela, que mostra a mensagem no formulário (aplicarErros).
 */
export const errosInterceptor: HttpInterceptorFn = (requisicao, proximo) => {
  const avisos = inject(AvisosService);

  return proximo(requisicao).pipe(
    catchError((erro: unknown) => {
      // O erro pode já ser um ErroApi: o de uma renovação do token que falhou, por exemplo.
      const erroApi =
        erro instanceof ErroApi
          ? erro
          : erro instanceof HttpErrorResponse
            ? ErroApi.de(erro)
            : null;
      if (erroApi === null) {
        return throwError(() => erro);
      }
      if (erroApi.falhaDoServidor && requisicao.context.get(AVISO_GLOBAL)) {
        avisos.erro(erroApi.mensagem);
      }
      return throwError(() => erroApi);
    }),
  );
};
