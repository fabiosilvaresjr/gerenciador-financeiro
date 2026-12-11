import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { Observable, of } from 'rxjs';
import { conferirRequisicoes, logar, providersDeTeste } from '../../testes/apoio';
import { AutenticacaoService } from '../core/autenticacao/autenticacao.service';
import { ComAlteracoesNaoSalvas, alteracoesNaoSalvasGuard } from './alteracoes-nao-salvas.guard';

class TelaFalsa implements ComAlteracoesNaoSalvas {
  perguntou = 0;
  constructor(
    private readonly alterada: boolean,
    private readonly resposta: boolean,
  ) {}
  temAlteracoesNaoSalvas(): boolean {
    return this.alterada;
  }
  confirmarSaida(): Observable<boolean> {
    this.perguntou++;
    return of(this.resposta);
  }
}

describe('alteracoesNaoSalvasGuard', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: providersDeTeste() });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => conferirRequisicoes(http));

  function rodar(tela: TelaFalsa) {
    return TestBed.runInInjectionContext(() =>
      alteracoesNaoSalvasGuard(
        tela,
        {} as ActivatedRouteSnapshot,
        {} as RouterStateSnapshot,
        {} as RouterStateSnapshot,
      ),
    );
  }

  it('sem alterações: deixa sair sem perguntar', () => {
    logar(TestBed.inject(AutenticacaoService), http);
    const tela = new TelaFalsa(false, false);
    expect(rodar(tela)).toBe(true);
    expect(tela.perguntou).toBe(0);
  });

  it('com alterações e a sessão aberta: a resposta da tela decide', () => {
    logar(TestBed.inject(AutenticacaoService), http);
    const fica = new TelaFalsa(true, false);
    let resposta: unknown;
    (rodar(fica) as Observable<boolean>).subscribe((r) => (resposta = r));
    expect(fica.perguntou).toBe(1);
    expect(resposta).toBe(false);
  });

  it('com alterações, mas a sessão acabou: deixa ir ao login sem perguntar', () => {
    const autenticacao = TestBed.inject(AutenticacaoService);
    logar(autenticacao, http);
    autenticacao.sessaoExpirada();
    const tela = new TelaFalsa(true, false);
    expect(rodar(tela)).toBe(true);
    expect(tela.perguntou).toBe(0);
  });
});
