import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  conferirRequisicoes,
  corpoDeErro,
  NAO_AUTORIZADO,
  providersDeTeste,
  respostaLogin,
  TelaVazia,
  URL_LOGIN,
} from '../../../testes/apoio';
import { enviar, preencher, texto } from '../../../testes/telas';
import {
  AVISO_CADASTRO_FEITO,
  AutenticacaoService,
} from '../../core/autenticacao/autenticacao.service';
import { Login } from './login';

describe('Login', () => {
  const rotas: Routes = [
    { path: 'login', component: Login },
    { path: 'contas', component: TelaVazia },
    { path: '', component: TelaVazia },
  ];
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: providersDeTeste(rotas) });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => conferirRequisicoes(http));

  it('entra e volta para a rota pedida antes do login', async () => {
    await harness.navigateByUrl('/login?voltar=%2Fcontas', Login);
    preencher(harness.fixture, 'username', 'ana');
    preencher(harness.fixture, 'password', 'segredo');
    await enviar(harness.fixture);

    const requisicao = http.expectOne(URL_LOGIN);
    expect(requisicao.request.body).toEqual({ username: 'ana', password: 'segredo' });
    requisicao.flush(respostaLogin('token-1'));
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/contas');
    expect(TestBed.inject(AutenticacaoService).token()).toBe('token-1');
  });

  it('um ?voltar de fora do app leva ao início', async () => {
    await harness.navigateByUrl('/login?voltar=https%3A%2F%2Foutro.site', Login);
    preencher(harness.fixture, 'username', 'ana');
    preencher(harness.fixture, 'password', 'segredo');
    await enviar(harness.fixture);
    http.expectOne(URL_LOGIN).flush(respostaLogin('token-1'));
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('senha errada: mostra a mensagem da API no topo', async () => {
    await harness.navigateByUrl('/login', Login);
    preencher(harness.fixture, 'username', 'ana');
    preencher(harness.fixture, 'password', 'errada');
    await enviar(harness.fixture);
    http.expectOne(URL_LOGIN).flush(corpoDeErro(401, 'Usuário ou senha inválidos'), NAO_AUTORIZADO);
    await harness.fixture.whenStable();

    expect(texto(harness.fixture, '.recado-de-erro')).toBe('Usuário ou senha inválidos');
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('campos vazios: não chama a API e mostra "Campo obrigatório."', async () => {
    await harness.navigateByUrl('/login', Login);
    await enviar(harness.fixture);

    http.expectNone(URL_LOGIN);
    expect(texto(harness.fixture, 'mat-error')).toBe('Campo obrigatório.');
  });

  it('mostra o recado deixado pelo cadastro', async () => {
    TestBed.inject(AutenticacaoService).avisar(AVISO_CADASTRO_FEITO);
    await harness.navigateByUrl('/login', Login);

    expect(texto(harness.fixture, '.recado')).toBe(AVISO_CADASTRO_FEITO);
  });
});
