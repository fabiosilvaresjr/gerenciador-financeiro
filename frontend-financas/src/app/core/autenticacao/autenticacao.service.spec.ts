import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  AvisosFalsos,
  conferirRequisicoes,
  corpoDeErro,
  logar,
  NAO_AUTORIZADO,
  providersDeTeste,
  respostaLogin,
  URL_LOGIN,
  URL_LOGOUT,
  URL_REFRESH,
} from '../../../testes/apoio';
import { AvisosService } from '../erros/avisos.service';
import { ErroApi, MENSAGEM_SEM_CONEXAO } from '../erros/erro-api';
import {
  AVISO_SAIU_EM_OUTRA_ABA,
  AVISO_SESSAO_EXPIRADA,
  AutenticacaoService,
  CABECALHO_FINANCAS,
} from './autenticacao.service';

describe('AutenticacaoService', () => {
  let autenticacao: AutenticacaoService;
  let http: HttpTestingController;
  let roteador: Router;
  let avisos: AvisosFalsos;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: providersDeTeste() });
    autenticacao = TestBed.inject(AutenticacaoService);
    http = TestBed.inject(HttpTestingController);
    roteador = TestBed.inject(Router);
    avisos = TestBed.inject(AvisosService) as unknown as AvisosFalsos;
  });

  afterEach(() => conferirRequisicoes(http));

  describe('ao abrir a página (restaurarSessao)', () => {
    it('com cookie válido: chama o /refresh sem corpo, com X-Financas, e abre a sessão', async () => {
      const restauracao = autenticacao.restaurarSessao();
      expect(autenticacao.estado()).toBe('verificando');

      const requisicao = http.expectOne(URL_REFRESH);
      expect(requisicao.request.method).toBe('POST');
      expect(requisicao.request.body).toBeNull();
      expect(requisicao.request.headers.get(CABECALHO_FINANCAS)).toBe('1');
      expect(requisicao.request.headers.has('Authorization')).toBe(false);
      requisicao.flush(respostaLogin('token-1'));
      await restauracao;

      expect(autenticacao.estado()).toBe('autenticado');
      expect(autenticacao.token()).toBe('token-1');
      expect(autenticacao.usuario()).toEqual({ id: 1, username: 'ana', email: 'ana@exemplo.com' });
    });

    it('sem cookie (401): fica anônimo, sem recado e sem erro', async () => {
      const restauracao = autenticacao.restaurarSessao();
      http.expectOne(URL_REFRESH).flush(corpoDeErro(401, 'Refresh token inválido'), NAO_AUTORIZADO);
      await restauracao;

      expect(autenticacao.estado()).toBe('anonimo');
      expect(autenticacao.token()).toBeNull();
      expect(autenticacao.aviso()).toBeNull();
    });

    it('sem conexão: fica anônimo, com o recado para o login, sem aviso geral', async () => {
      const restauracao = autenticacao.restaurarSessao();
      http.expectOne(URL_REFRESH).error(new ProgressEvent('error'));
      await restauracao;

      expect(autenticacao.estado()).toBe('anonimo');
      expect(autenticacao.aviso()).toBe(MENSAGEM_SEM_CONEXAO);
      expect(avisos.mensagens).toEqual([]);
    });

    it('chamada pela inicialização e pelos guards ao mesmo tempo: um /refresh só', async () => {
      const primeira = autenticacao.restaurarSessao();
      const segunda = autenticacao.restaurarSessao();
      http.expectOne(URL_REFRESH).flush(respostaLogin('token-1'));
      await Promise.all([primeira, segunda]);

      expect(autenticacao.autenticado()).toBe(true);
    });
  });

  describe('login', () => {
    it('guarda o access token só em memória: nada no localStorage, sessionStorage ou cookie', () => {
      logar(autenticacao, http, 'token-secreto');

      expect(autenticacao.token()).toBe('token-secreto');
      expect(localStorage.length).toBe(0);
      expect(sessionStorage.length).toBe(0);
      expect(document.cookie).not.toContain('token-secreto');
    });

    it('senha errada: devolve o ErroApi com a mensagem da API e continua anônimo', () => {
      let erro: unknown;
      autenticacao
        .login({ username: 'ana', password: 'errada' })
        .subscribe({ error: (e) => (erro = e) });
      http
        .expectOne(URL_LOGIN)
        .flush(corpoDeErro(401, 'Usuário ou senha inválidos'), NAO_AUTORIZADO);

      expect(erro).toBeInstanceOf(ErroApi);
      expect((erro as ErroApi).mensagem).toBe('Usuário ou senha inválidos');
      expect(autenticacao.autenticado()).toBe(false);
    });
  });

  describe('renovar', () => {
    beforeEach(() => logar(autenticacao, http, 'token-velho'));

    it('duas renovações ao mesmo tempo: um /refresh só, e as duas recebem o mesmo token', () => {
      const tokens: string[] = [];
      autenticacao.renovar().subscribe((t) => tokens.push(t));
      autenticacao.renovar().subscribe((t) => tokens.push(t));

      http.expectOne(URL_REFRESH).flush(respostaLogin('token-novo'));

      expect(tokens).toEqual(['token-novo', 'token-novo']);
      expect(autenticacao.token()).toBe('token-novo');
    });

    it('uma renovação depois de outra já terminada faz um /refresh novo', () => {
      autenticacao.renovar().subscribe();
      http.expectOne(URL_REFRESH).flush(respostaLogin('token-2'));

      let token: string | undefined;
      autenticacao.renovar().subscribe((t) => (token = t));
      http.expectOne(URL_REFRESH).flush(respostaLogin('token-3'));

      expect(token).toBe('token-3');
    });

    it('/refresh com 401: encerra a sessão, vai ao login guardando a rota e passa o erro adiante', async () => {
      await roteador.navigateByUrl('/contas');
      const navegar = vi.spyOn(roteador, 'navigate');
      let erro: unknown;

      autenticacao.renovar().subscribe({ error: (e) => (erro = e) });
      http.expectOne(URL_REFRESH).flush(corpoDeErro(401, 'Refresh token inválido'), NAO_AUTORIZADO);

      expect((erro as ErroApi).status).toBe(401);
      expect(autenticacao.token()).toBeNull();
      expect(autenticacao.aviso()).toBe(AVISO_SESSAO_EXPIRADA);
      expect(navegar).toHaveBeenCalledOnce();
      expect(navegar).toHaveBeenCalledWith(['/login'], { queryParams: { voltar: '/contas' } });
    });

    it('/refresh sem conexão: a sessão continua (o cookie pode estar válido)', () => {
      const navegar = vi.spyOn(roteador, 'navigate');
      let erro: unknown;

      autenticacao.renovar().subscribe({ error: (e) => (erro = e) });
      http.expectOne(URL_REFRESH).error(new ProgressEvent('error'));

      expect((erro as ErroApi).status).toBe(0);
      expect(autenticacao.autenticado()).toBe(true);
      expect(autenticacao.token()).toBe('token-velho');
      expect(navegar).not.toHaveBeenCalled();
    });
  });

  describe('sair', () => {
    let outraAba: BroadcastChannel;
    let recebidas: unknown[];

    beforeEach(() => {
      logar(autenticacao, http);
      recebidas = [];
      outraAba = new BroadcastChannel('financas-sessao');
      outraAba.onmessage = (evento) => recebidas.push(evento.data);
    });

    afterEach(() => outraAba.close());

    it('chama o /logout com X-Financas, limpa o token, avisa as outras abas e vai ao login', async () => {
      const navegar = vi.spyOn(roteador, 'navigate');
      autenticacao.sair().subscribe();

      const requisicao = http.expectOne(URL_LOGOUT);
      expect(requisicao.request.headers.get(CABECALHO_FINANCAS)).toBe('1');
      requisicao.flush(null, { status: 204, statusText: 'No Content' });
      // A mensagem entre abas chega depois; espera por ela (um tempo fixo falhava com a CPU ocupada).
      await vi.waitFor(() => expect(recebidas).toEqual(['saiu']));

      expect(autenticacao.token()).toBeNull();
      expect(autenticacao.estado()).toBe('anonimo');
      expect(recebidas).toEqual(['saiu']);
      expect(navegar).toHaveBeenCalledWith(['/login']);
    });

    it('com erro 500 na API: limpa o token mesmo assim, sem aviso geral', () => {
      autenticacao.sair().subscribe();
      http
        .expectOne(URL_LOGOUT)
        .flush(corpoDeErro(500, 'Erro'), { status: 500, statusText: 'Server Error' });

      expect(autenticacao.token()).toBeNull();
      expect(avisos.mensagens).toEqual([]);
    });

    it('sem conexão: limpa o token mesmo assim', () => {
      autenticacao.sair().subscribe();
      http.expectOne(URL_LOGOUT).error(new ProgressEvent('error'));

      expect(autenticacao.token()).toBeNull();
    });
  });

  it('saiu em outra aba: limpa a sessão desta e vai ao login com o recado', async () => {
    logar(autenticacao, http);
    const navegar = vi.spyOn(roteador, 'navigate');
    const outraAba = new BroadcastChannel('financas-sessao');

    outraAba.postMessage('saiu');
    await vi.waitFor(() => expect(autenticacao.token()).toBeNull());
    outraAba.close();

    expect(autenticacao.token()).toBeNull();
    expect(autenticacao.aviso()).toBe(AVISO_SAIU_EM_OUTRA_ABA);
    expect(navegar).toHaveBeenCalledWith(['/login']);
  });
});
