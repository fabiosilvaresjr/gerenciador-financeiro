// Apoio comum aos testes (fora do build do app: ver tsconfig.app.json).
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, EnvironmentProviders, Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { Routes, provideRouter } from '@angular/router';
import { INTERCEPTORS_HTTP } from '../app/app.config';
import { AutenticacaoService } from '../app/core/autenticacao/autenticacao.service';
import { RespostaLogin } from '../app/core/autenticacao/modelos';
import { AvisosService } from '../app/core/erros/avisos.service';
import { provideLocalePtBr } from '../app/core/locale';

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
  readonly informacoes: string[] = [];
  info(texto: string): void {
    this.informacoes.push(texto);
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

/**
 * HttpClient com os interceptors do app (a mesma lista, na mesma ordem) e a API simulada, pt-BR e
 * Material sem animações.
 */
export function providersDeTeste(
  rotas: Routes = ROTAS_DE_TESTE,
): (Provider | EnvironmentProviders)[] {
  return [
    provideRouter(rotas),
    provideHttpClient(withInterceptors(INTERCEPTORS_HTTP)),
    provideHttpClientTesting(),
    { provide: AvisosService, useClass: AvisosFalsos },
    provideLocalePtBr(),
    // Sem animações do Material: no jsdom elas nunca terminam, e um diálogo nunca fecharia.
    { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
  ];
}

/**
 * Para o afterEach: confere que nenhuma requisição ficou sem resposta e SEMPRE reinicia o TestBed.
 * Sem o reinício, quando a conferência falha (um teste quebrado deixou uma requisição aberta), o
 * Vitest pula a limpeza do Angular, e todos os testes seguintes do arquivo falham também.
 */
export function conferirRequisicoes(http: HttpTestingController): void {
  try {
    http.verify();
  } finally {
    TestBed.resetTestingModule();
  }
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
