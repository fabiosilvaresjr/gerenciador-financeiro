import { HttpClient } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  conferirRequisicoes,
  corpoDeErro,
  logar,
  NAO_AUTORIZADO,
  providersDeTeste,
  respostaLogin,
  URL_LOGIN,
  URL_REFRESH,
} from '../../../testes/apoio';
import { ErroApi } from '../erros/erro-api';
import { AVISO_SESSAO_EXPIRADA, AutenticacaoService } from './autenticacao.service';

describe('autenticacaoInterceptor', () => {
  let cliente: HttpClient;
  let http: HttpTestingController;
  let autenticacao: AutenticacaoService;
  let roteador: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: providersDeTeste() });
    cliente = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
    autenticacao = TestBed.inject(AutenticacaoService);
    roteador = TestBed.inject(Router);
  });

  afterEach(() => conferirRequisicoes(http));

  function autorizacao(url: string): string | null {
    return http.expectOne(url).request.headers.get('Authorization');
  }

  describe('cabeçalho Authorization', () => {
    it('vai nas chamadas à API com o token da sessão', () => {
      logar(autenticacao, http, 'token-1');
      cliente.get('/api/contas').subscribe();
      expect(autorizacao('/api/contas')).toBe('Bearer token-1');
    });

    it('não vai nas rotas /api/auth (login, refresh, logout) nem fora da API', () => {
      logar(autenticacao, http, 'token-1');
      cliente.post(URL_LOGIN, {}).subscribe();
      cliente.post(URL_REFRESH, null).subscribe();
      cliente.get('/favicon.ico').subscribe();

      expect(autorizacao(URL_LOGIN)).toBeNull();
      expect(autorizacao(URL_REFRESH)).toBeNull();
      expect(autorizacao('/favicon.ico')).toBeNull();
    });

    it('sem sessão, a requisição sai sem o cabeçalho', () => {
      cliente.get('/api/contas').subscribe();
      expect(autorizacao('/api/contas')).toBeNull();
    });
  });

  describe('401 da API', () => {
    beforeEach(() => logar(autenticacao, http, 'token-velho'));

    it('renova o token e repete a requisição com o token novo', () => {
      let resposta: unknown;
      cliente.get('/api/contas').subscribe((r) => (resposta = r));

      http.expectOne('/api/contas').flush(corpoDeErro(401, 'Não autorizado'), NAO_AUTORIZADO);
      http.expectOne(URL_REFRESH).flush(respostaLogin('token-novo'));
      const repetida = http.expectOne('/api/contas');
      expect(repetida.request.headers.get('Authorization')).toBe('Bearer token-novo');
      repetida.flush([{ id: 1 }]);

      expect(resposta).toEqual([{ id: 1 }]);
    });

    it('3 requisições com 401 ao mesmo tempo: um /refresh só, e as 3 são repetidas', () => {
      const urls = ['/api/contas', '/api/categorias', '/api/transacoes'];
      const respostas: unknown[] = [];
      urls.forEach((url) => cliente.get(url).subscribe((r) => respostas.push(r)));

      urls.forEach((url) =>
        http.expectOne(url).flush(corpoDeErro(401, 'Não autorizado'), NAO_AUTORIZADO),
      );
      // expectOne falha se houver mais de um /refresh.
      http.expectOne(URL_REFRESH).flush(respostaLogin('token-novo'));

      urls.forEach((url) => {
        const repetida = http.expectOne(url);
        expect(repetida.request.headers.get('Authorization')).toBe('Bearer token-novo');
        repetida.flush(url);
      });
      expect(respostas).toEqual(urls);
    });

    it('401 atrasado (o token já foi trocado por outra renovação): repete sem renovar de novo', () => {
      cliente.get('/api/contas').subscribe();
      cliente.get('/api/categorias').subscribe();
      const contas = http.expectOne('/api/contas');
      const categorias = http.expectOne('/api/categorias');

      // A primeira recebe 401 e renova o token.
      contas.flush(corpoDeErro(401, 'Não autorizado'), NAO_AUTORIZADO);
      http.expectOne(URL_REFRESH).flush(respostaLogin('token-novo'));
      http.expectOne('/api/contas').flush([]);

      // A segunda saiu com o token velho e só agora volta com 401.
      categorias.flush(corpoDeErro(401, 'Não autorizado'), NAO_AUTORIZADO);
      http.expectNone(URL_REFRESH);
      const repetida = http.expectOne('/api/categorias');
      expect(repetida.request.headers.get('Authorization')).toBe('Bearer token-novo');
      repetida.flush([]);
    });

    it('a repetição também dá 401: não renova de novo (sem laço) e encerra a sessão', () => {
      const navegar = vi.spyOn(roteador, 'navigate');
      let erro: unknown;
      cliente.get('/api/contas').subscribe({ error: (e) => (erro = e) });

      http.expectOne('/api/contas').flush(corpoDeErro(401, 'Não autorizado'), NAO_AUTORIZADO);
      http.expectOne(URL_REFRESH).flush(respostaLogin('token-novo'));
      http.expectOne('/api/contas').flush(corpoDeErro(401, 'Não autorizado'), NAO_AUTORIZADO);
      http.expectNone(URL_REFRESH);

      expect((erro as ErroApi).status).toBe(401);
      expect(autenticacao.autenticado()).toBe(false);
      expect(autenticacao.aviso()).toBe(AVISO_SESSAO_EXPIRADA);
      expect(navegar).toHaveBeenCalledOnce();
    });

    it('/refresh com 401: todas as requisições recebem o erro e o app vai ao login uma vez', async () => {
      await roteador.navigateByUrl('/contas');
      const navegar = vi.spyOn(roteador, 'navigate');
      const erros: unknown[] = [];
      const urls = ['/api/contas', '/api/categorias', '/api/transacoes'];
      urls.forEach((url) => cliente.get(url).subscribe({ error: (e) => erros.push(e) }));

      urls.forEach((url) =>
        http.expectOne(url).flush(corpoDeErro(401, 'Não autorizado'), NAO_AUTORIZADO),
      );
      http.expectOne(URL_REFRESH).flush(corpoDeErro(401, 'Refresh token inválido'), NAO_AUTORIZADO);

      expect(erros).toHaveLength(3);
      erros.forEach((erro) => expect((erro as ErroApi).status).toBe(401));
      expect(autenticacao.token()).toBeNull();
      expect(navegar).toHaveBeenCalledOnce();
      expect(navegar).toHaveBeenCalledWith(['/login'], { queryParams: { voltar: '/contas' } });
    });

    it('/refresh sem conexão: a requisição recebe o erro de conexão e a sessão continua', () => {
      const navegar = vi.spyOn(roteador, 'navigate');
      let erro: unknown;
      cliente.get('/api/contas').subscribe({ error: (e) => (erro = e) });

      http.expectOne('/api/contas').flush(corpoDeErro(401, 'Não autorizado'), NAO_AUTORIZADO);
      http.expectOne(URL_REFRESH).error(new ProgressEvent('error'));

      expect((erro as ErroApi).status).toBe(0);
      expect(autenticacao.autenticado()).toBe(true);
      expect(navegar).not.toHaveBeenCalled();
    });

    it('403 e 500 não disparam renovação', () => {
      cliente.get('/api/contas').subscribe({ error: () => undefined });
      cliente.get('/api/categorias').subscribe({ error: () => undefined });

      http.expectOne('/api/contas').flush(corpoDeErro(403, 'Proibido'), {
        status: 403,
        statusText: 'Forbidden',
      });
      http.expectOne('/api/categorias').flush(corpoDeErro(500, 'Erro'), {
        status: 500,
        statusText: 'Server Error',
      });
      http.expectNone(URL_REFRESH);
    });
  });

  it('401 do /login (senha errada) não dispara renovação', () => {
    let erro: unknown;
    autenticacao
      .login({ username: 'ana', password: 'errada' })
      .subscribe({ error: (e) => (erro = e) });

    http.expectOne(URL_LOGIN).flush(corpoDeErro(401, 'Usuário ou senha inválidos'), NAO_AUTORIZADO);
    http.expectNone(URL_REFRESH);
    expect((erro as ErroApi).mensagem).toBe('Usuário ou senha inválidos');
  });

  it('401 do próprio /refresh não dispara outro /refresh', () => {
    logar(autenticacao, http, 'token-velho');
    let erro: unknown;
    autenticacao.renovar().subscribe({ error: (e) => (erro = e) });

    http.expectOne(URL_REFRESH).flush(corpoDeErro(401, 'Refresh token inválido'), NAO_AUTORIZADO);
    http.expectNone(URL_REFRESH);
    expect((erro as ErroApi).status).toBe(401);
  });
});
