import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { autenticacaoInterceptor } from './core/autenticacao/autenticacao.interceptor';
import { AutenticacaoService } from './core/autenticacao/autenticacao.service';
import { errosInterceptor } from './core/erros/erros.interceptor';
import { registrarIcones } from './core/icones';
import { provideLocalePtBr } from './core/locale';

/**
 * Os interceptors HTTP, nesta ordem. A ordem importa: o primeiro fica por fora. O de erros só vê o
 * resultado final, depois de o de autenticação ter tentado renovar o token e repetir a requisição.
 * Exportado para os testes usarem exatamente a mesma lista.
 */
export const INTERCEPTORS_HTTP = [errosInterceptor, autenticacaoInterceptor];

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors(INTERCEPTORS_HTTP)),
    provideLocalePtBr(),
    { provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { appearance: 'outline' } },
    provideAppInitializer(registrarIcones),
    // Ao abrir ou recarregar a página: tenta recuperar a sessão pelo cookie antes da primeira
    // tela (os guards esperam esse mesmo /refresh).
    provideAppInitializer(() => inject(AutenticacaoService).restaurarSessao()),
  ],
};
