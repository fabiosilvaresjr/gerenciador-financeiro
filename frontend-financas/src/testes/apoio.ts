// Apoio comum aos testes (fora do build do app: ver tsconfig.app.json).
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, EnvironmentProviders, Provider } from '@angular/core';
import { Routes, provideRouter } from '@angular/router';
import { INTERCEPTORS_HTTP } from '../app/app.config';
import { AutenticacaoService } from '../app/core/autenticacao/autenticacao.service';
import { RespostaLogin } from '../app/core/autenticacao/modelos';
import { AvisosService } from '../app/core/erros/avisos.service';

export const URL_REFRESH = '/api/auth/refresh';
export const URL_LOGIN = '/api/auth/login';
export const URL_LOGOUT = '/api/auth/logout';

/** Corpo do login/refresh da API com o access token dado. */
export function respostaLogin(token: string): RespostaLogin {
  return {
    token,
    tipo: 'Bearer',
    id: 1,
    username: 'ana',
    email: 'ana@exemplo.com',
    roles: ['ROLE_USER'],
  };
}

/** Corpo de erro no formato padronizado da API (item 18). */
export function corpoDeErro(status: number, message: string, campos?: unknown[]) {
  return {
    timestamp: '2026-06-15T12:00:00',
    status,
    error: 'Erro',
    message,
    path: '/api/teste',
    ...(campos ? { campos } : {}),
  };
}

export const NAO_AUTORIZADO = { status: 401, statusText: 'Unauthorized' };

/** Guarda os avisos gerais em vez de abrir o snackbar. */
export class AvisosFalsos {
  readonly mensagens: string[] = [];
  erro(texto: string): void {
    this.mensagens.push(texto);
  }
}

@Component({ template: '' })
export class TelaVazia {}

/** Rotas de mentira para os testes que navegam. */
export const ROTAS_DE_TESTE: Routes = [
  { path: 'login', component: TelaVazia },
  { path: 'contas', component: TelaVazia },
  { path: '', component: TelaVazia },
];

/** HttpClient com os interceptors do app (a mesma lista, na mesma ordem) e a API simulada. */
export function providersDeTeste(
  rotas: Routes = ROTAS_DE_TESTE,
): (Provider | EnvironmentProviders)[] {
  return [
    provideRouter(rotas),
    provideHttpClient(withInterceptors(INTERCEPTORS_HTTP)),
    provideHttpClientTesting(),
    { provide: AvisosService, useClass: AvisosFalsos },
  ];
}

/** Faz o login pela API simulada, deixando a sessão aberta com o token dado. */
export function logar(
  autenticacao: AutenticacaoService,
  http: HttpTestingController,
  token = 'token-1',
): void {
  autenticacao.login({ username: 'ana', password: 'segredo' }).subscribe();
  http.expectOne(URL_LOGIN).flush(respostaLogin(token));
}

/** Espera as mensagens do BroadcastChannel e as promessas pendentes. */
export function esperarUmPouco(ms = 20): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
