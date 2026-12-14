import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  conferirRequisicoes,
  corpoDeErro,
  providersDeTeste,
  TelaVazia,
} from '../../../testes/apoio';
import { enviar, preencher, texto } from '../../../testes/telas';
import {
  AVISO_CADASTRO_FEITO,
  AutenticacaoService,
} from '../../core/autenticacao/autenticacao.service';
import { Cadastro } from './cadastro';

const URL_CADASTRO = '/api/auth/register';

describe('Cadastro', () => {
  const rotas: Routes = [
    { path: 'cadastro', component: Cadastro },
    { path: 'login', component: TelaVazia },
  ];
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: providersDeTeste(rotas) });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/cadastro', Cadastro);
  });

  afterEach(() => conferirRequisicoes(http));

  async function preencherEEnviar(): Promise<void> {
    preencher(harness.fixture, 'username', 'ana');
    preencher(harness.fixture, 'email', 'ana@exemplo.com');
    preencher(harness.fixture, 'password', 'segredo1');
    await enviar(harness.fixture);
  }

  it('cadastra e vai para o login com "Cadastro feito", sem entrar direto', async () => {
    await preencherEEnviar();
    const requisicao = http.expectOne(URL_CADASTRO);
    expect(requisicao.request.body).toEqual({
      username: 'ana',
      email: 'ana@exemplo.com',
      password: 'segredo1',
    });
    requisicao.flush(
      { id: 1, username: 'ana', email: 'ana@exemplo.com', roles: ['ROLE_USER'] },
      {
        status: 201,
        statusText: 'Created',
      },
    );
    await harness.fixture.whenStable();

    const autenticacao = TestBed.inject(AutenticacaoService);
    expect(TestBed.inject(Router).url).toBe('/login');
    expect(autenticacao.aviso()).toBe(AVISO_CADASTRO_FEITO);
    expect(autenticacao.autenticado()).toBe(false);
  });

  it('400 com campos: a mensagem da API aparece embaixo do campo', async () => {
    await preencherEEnviar();
    http
      .expectOne(URL_CADASTRO)
      .flush(
        corpoDeErro(400, 'Dados inválidos', [
          { campo: 'email', mensagem: 'O email informado é inválido' },
        ]),
        { status: 400, statusText: 'Bad Request' },
      );
    await harness.fixture.whenStable();

    expect(texto(harness.fixture, 'mat-error')).toBe('O email informado é inválido');
    expect(texto(harness.fixture, '.recado-de-erro')).toBeNull();
  });

  it('409 (username em uso): a mensagem da API aparece no topo', async () => {
    await preencherEEnviar();
    http.expectOne(URL_CADASTRO).flush(corpoDeErro(409, 'Username já está em uso'), {
      status: 409,
      statusText: 'Conflict',
    });
    await harness.fixture.whenStable();

    expect(texto(harness.fixture, '.recado-de-erro')).toBe('Username já está em uso');
    expect(TestBed.inject(Router).url).toBe('/cadastro');
  });

  it('senha curta: avisa antes de enviar, com o mesmo limite da API', async () => {
    preencher(harness.fixture, 'username', 'ana');
    preencher(harness.fixture, 'email', 'ana@exemplo.com');
    preencher(harness.fixture, 'password', '12345');
    await enviar(harness.fixture);

    http.expectNone(URL_CADASTRO);
    expect(texto(harness.fixture, 'mat-error')).toBe('Use pelo menos 6 caracteres.');
  });

  it('senha longa em bytes: 37 "ç" (74 bytes) avisa antes de enviar; 36 (72 bytes) vai para a API', async () => {
    preencher(harness.fixture, 'username', 'ana');
    preencher(harness.fixture, 'email', 'ana@exemplo.com');
    preencher(harness.fixture, 'password', 'ç'.repeat(37));
    await enviar(harness.fixture);

    http.expectNone(URL_CADASTRO);
    expect(texto(harness.fixture, 'mat-error')).toBe(
      'Use no máximo 72 caracteres (letras com acento contam como 2).',
    );

    preencher(harness.fixture, 'password', 'ç'.repeat(36));
    await enviar(harness.fixture);
    expect(http.expectOne(URL_CADASTRO).request.body.password).toBe('ç'.repeat(36));
  });
});
