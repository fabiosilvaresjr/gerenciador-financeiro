import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { NavigationStart, Router, Routes } from '@angular/router';
import { filter } from 'rxjs';
import { appConfig } from '../../app.config';
import {
  AvisosFalsos,
  conferirRequisicoes,
  corpoDeErro,
  esperarUmPouco,
  logar,
  NAO_AUTORIZADO,
  providersDeTeste,
  respostaLogin,
  TelaVazia,
  URL_REFRESH,
} from '../../../testes/apoio';
import { AvisosService } from '../erros/avisos.service';
import { AutenticacaoService } from './autenticacao.service';
import { anonimoGuard, autenticadoGuard } from './guards';
import { parametrosDeVolta, rotaDeVolta } from './rota-de-volta';

/** Guarda as URLs de todas as navegações que começaram. */
function registrarNavegacoes(roteador: Router): string[] {
  const urls: string[] = [];
  roteador.events
    .pipe(filter((evento) => evento instanceof NavigationStart))
    .subscribe((evento) => urls.push(evento.url));
  return urls;
}

describe('ao abrir o app (configuração real)', () => {
  it('com cookie válido, o F5 numa rota protegida vai direto a ela, sem passar pelo login', async () => {
    // O app de verdade (app.config.ts e app.routes.ts), só com a API simulada.
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        provideHttpClientTesting(),
        { provide: AvisosService, useClass: AvisosFalsos },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const roteador = TestBed.inject(Router);
    const navegacoes = registrarNavegacoes(roteador);

    // F5 em "/" (Início, protegida). O /refresh da inicialização ainda não respondeu quando a
    // navegação chega ao guard (a espera abaixo garante isso): o guard tem que esperar a resposta
    // em vez de decidir na hora (o que mandaria ao login).
    const navegacao = roteador.navigateByUrl('/');
    await esperarUmPouco();
    http.expectOne(URL_REFRESH).flush(respostaLogin('token-1'));

    expect(await navegacao).toBe(true);
    expect(roteador.url).toBe('/');
    expect(navegacoes).toEqual(['/']);
    http.verify();
  });
});

describe('guards', () => {
  const rotas: Routes = [
    { path: 'login', component: TelaVazia, canActivate: [anonimoGuard] },
    { path: 'contas', component: TelaVazia, canActivate: [autenticadoGuard] },
    { path: '', component: TelaVazia, canActivate: [autenticadoGuard] },
  ];
  let http: HttpTestingController;
  let roteador: Router;
  let autenticacao: AutenticacaoService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: providersDeTeste(rotas) });
    http = TestBed.inject(HttpTestingController);
    roteador = TestBed.inject(Router);
    autenticacao = TestBed.inject(AutenticacaoService);
  });

  afterEach(() => conferirRequisicoes(http));

  // A navegação chama o guard depois de um passo assíncrono: espera o /refresh aparecer.
  function refreshPedido() {
    return vi.waitFor(() => http.expectOne(URL_REFRESH));
  }

  it('sem sessão (refresh 401), a rota protegida leva ao login guardando a rota pedida', async () => {
    const navegacao = roteador.navigateByUrl('/contas?mes=2026-06');
    (await refreshPedido()).flush(corpoDeErro(401, 'Sem cookie'), NAO_AUTORIZADO);
    await navegacao;

    expect(roteador.url).toBe('/login?voltar=%2Fcontas%3Fmes%3D2026-06');
  });

  it('sem sessão, a rota inicial leva ao login sem ?voltar', async () => {
    const navegacao = roteador.navigateByUrl('/');
    (await refreshPedido()).flush(corpoDeErro(401, 'Sem cookie'), NAO_AUTORIZADO);
    await navegacao;

    expect(roteador.url).toBe('/login');
  });

  it('logado, o login leva ao início', async () => {
    const restauracao = autenticacao.restaurarSessao();
    http.expectOne(URL_REFRESH).flush(corpoDeErro(401, 'Sem cookie'), NAO_AUTORIZADO);
    await restauracao;
    logar(autenticacao, http);

    await roteador.navigateByUrl('/login');
    expect(roteador.url).toBe('/');
  });

  it('sem sessão, o login abre normalmente', async () => {
    const navegacao = roteador.navigateByUrl('/login');
    (await refreshPedido()).flush(corpoDeErro(401, 'Sem cookie'), NAO_AUTORIZADO);
    await navegacao;

    expect(roteador.url).toBe('/login');
  });
});

describe('rotaDeVolta', () => {
  it('aceita caminhos do app', () => {
    expect(rotaDeVolta('/contas')).toBe('/contas');
    expect(rotaDeVolta('/transacoes?mes=2026-06')).toBe('/transacoes?mes=2026-06');
  });

  it('troca endereços de fora (e vazio) pelo início', () => {
    for (const externo of [
      'https://outro.site',
      '//outro.site',
      '/\\outro.site',
      'contas',
      '',
      null,
    ]) {
      expect(rotaDeVolta(externo)).toBe('/');
    }
  });

  it('parametrosDeVolta não guarda o início nem o próprio login', () => {
    expect(parametrosDeVolta('/contas')).toEqual({ voltar: '/contas' });
    expect(parametrosDeVolta('/')).toEqual({});
    expect(parametrosDeVolta('/login?voltar=%2Fcontas')).toEqual({});
  });
});
