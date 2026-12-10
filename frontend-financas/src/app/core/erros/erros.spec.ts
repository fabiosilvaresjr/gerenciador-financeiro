import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import {
  AvisosFalsos,
  conferirRequisicoes,
  corpoDeErro,
  providersDeTeste,
} from '../../../testes/apoio';
import { aplicarErros } from './aplicar-erros';
import { AvisosService } from './avisos.service';
import { ErroApi, MENSAGEM_ERRO_NO_SERVIDOR, MENSAGEM_SEM_CONEXAO } from './erro-api';
import { AVISO_GLOBAL } from './erros.interceptor';

describe('errosInterceptor', () => {
  let cliente: HttpClient;
  let http: HttpTestingController;
  let avisos: AvisosFalsos;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: providersDeTeste() });
    cliente = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
    avisos = TestBed.inject(AvisosService) as unknown as AvisosFalsos;
  });

  afterEach(() => conferirRequisicoes(http));

  /** Faz um GET, responde com o status e o corpo dados e devolve o erro que a tela recebe. */
  function erroRecebido(
    status: number,
    corpo: string | object | null,
    contexto?: HttpContext,
  ): ErroApi {
    let erro: unknown;
    cliente.get('/api/contas', { context: contexto }).subscribe({ error: (e) => (erro = e) });
    http.expectOne('/api/contas').flush(corpo, { status, statusText: 'Erro' });
    expect(erro).toBeInstanceOf(ErroApi);
    return erro as ErroApi;
  }

  it('400 com campos: mensagem e campos da API, sem aviso geral', () => {
    const erro = erroRecebido(
      400,
      corpoDeErro(400, 'Dados inválidos', [{ campo: 'nome', mensagem: 'O nome é obrigatório' }]),
    );

    expect(erro.status).toBe(400);
    expect(erro.mensagem).toBe('Dados inválidos');
    expect(erro.campos).toEqual([{ campo: 'nome', mensagem: 'O nome é obrigatório' }]);
    expect(avisos.mensagens).toEqual([]);
  });

  it('409: a mensagem da API, sem aviso geral', () => {
    const erro = erroRecebido(409, corpoDeErro(409, 'Username já está em uso'));

    expect(erro.mensagem).toBe('Username já está em uso');
    expect(erro.campos).toEqual([]);
    expect(avisos.mensagens).toEqual([]);
  });

  it('500: mensagem nossa (nunca a do servidor) e aviso geral', () => {
    const erro = erroRecebido(500, corpoDeErro(500, 'NullPointerException em Foo.java:42'));

    expect(erro.mensagem).toBe(MENSAGEM_ERRO_NO_SERVIDOR);
    expect(avisos.mensagens).toEqual([MENSAGEM_ERRO_NO_SERVIDOR]);
  });

  it('sem conexão (status 0): mensagem de conexão e aviso geral', () => {
    let erro: unknown;
    cliente.get('/api/contas').subscribe({ error: (e) => (erro = e) });
    http.expectOne('/api/contas').error(new ProgressEvent('error'));

    expect((erro as ErroApi).status).toBe(0);
    expect((erro as ErroApi).mensagem).toBe(MENSAGEM_SEM_CONEXAO);
    expect(avisos.mensagens).toEqual([MENSAGEM_SEM_CONEXAO]);
  });

  it('504 do proxy (API fora do ar): tratado como falta de conexão', () => {
    const erro = erroRecebido(504, 'Error occurred while trying to proxy');
    expect(erro.mensagem).toBe(MENSAGEM_SEM_CONEXAO);
  });

  it('com AVISO_GLOBAL desligado, não mostra o aviso geral', () => {
    erroRecebido(500, null, new HttpContext().set(AVISO_GLOBAL, false));
    expect(avisos.mensagens).toEqual([]);
  });

  it('resposta sem o corpo da API: mensagem padrão do status', () => {
    const padrao = (status: number) => ErroApi.de(new HttpErrorResponse({ status })).mensagem;
    expect(padrao(400)).toBe('Dados inválidos.');
    expect(padrao(401)).toBe('Não autorizado.');
    expect(padrao(403)).toBe('Acesso negado.');
    expect(padrao(409)).toBe('A operação conflita com os dados existentes.');
    // Pelo interceptor, com corpo vazio ou nulo:
    expect(erroRecebido(404, null).mensagem).toBe('Não encontrado.');
    expect(erroRecebido(406, '').mensagem).toBe('Não foi possível concluir a operação.');
  });

  it('itens de campos fora do formato são ignorados', () => {
    const erro = erroRecebido(
      400,
      corpoDeErro(400, 'Dados inválidos', [{ campo: 'nome', mensagem: 'ok' }, { campo: 1 }, null]),
    );
    expect(erro.campos).toEqual([{ campo: 'nome', mensagem: 'ok' }]);
  });
});

describe('aplicarErros', () => {
  function formulario() {
    return new FormGroup({
      username: new FormControl('ana', { nonNullable: true, validators: Validators.required }),
      email: new FormControl('ana@exemplo.com', { nonNullable: true }),
    });
  }

  it('põe cada campo da API no campo de mesmo nome e não deixa recado no topo', () => {
    const form = formulario();
    const recado = aplicarErros(
      form,
      new ErroApi(400, 'Dados inválidos', [
        { campo: 'username', mensagem: 'O username deve ter entre 3 e 50 caracteres' },
      ]),
    );

    expect(recado).toBeNull();
    expect(form.controls.username.getError('api')).toBe(
      'O username deve ter entre 3 e 50 caracteres',
    );
    expect(form.controls.username.touched).toBe(true);
    expect(form.controls.email.valid).toBe(true);
  });

  it('o erro da API some quando o usuário muda o campo', () => {
    const form = formulario();
    aplicarErros(form, new ErroApi(400, 'Dados inválidos', [{ campo: 'username', mensagem: 'x' }]));

    form.controls.username.setValue('bruno');
    expect(form.controls.username.valid).toBe(true);
  });

  it('erro sem campos (409, 401): a mensagem vai para o topo', () => {
    expect(aplicarErros(formulario(), new ErroApi(409, 'Username já está em uso'))).toBe(
      'Username já está em uso',
    );
  });

  it('campo que o formulário não tem: a mensagem vai para o topo', () => {
    const recado = aplicarErros(
      formulario(),
      new ErroApi(400, 'Dados inválidos', [{ campo: 'roles', mensagem: 'Valor inválido' }]),
    );
    expect(recado).toBe('Valor inválido');
  });

  it('sem conexão ou 5xx: nada no topo (o aviso geral já apareceu)', () => {
    expect(aplicarErros(formulario(), new ErroApi(0, MENSAGEM_SEM_CONEXAO))).toBeNull();
    expect(aplicarErros(formulario(), new ErroApi(500, MENSAGEM_ERRO_NO_SERVIDOR))).toBeNull();
  });
});
