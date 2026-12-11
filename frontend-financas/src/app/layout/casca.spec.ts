import { BreakpointObserver } from '@angular/cdk/layout';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import {
  conferirRequisicoes,
  logar,
  providersDeTeste,
  TelaVazia,
  URL_LOGOUT,
} from '../../testes/apoio';
import { texto } from '../../testes/telas';
import { AutenticacaoService } from '../core/autenticacao/autenticacao.service';
import { registrarIcones } from '../core/icones';
import { Casca } from './casca';

describe('Casca', () => {
  const rotas: Routes = [
    { path: 'login', component: TelaVazia },
    { path: '', component: Casca, children: [{ path: '', component: TelaVazia }] },
  ];
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: providersDeTeste(rotas) });
    TestBed.runInInjectionContext(registrarIcones);
    http = TestBed.inject(HttpTestingController);
    logar(TestBed.inject(AutenticacaoService), http);
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/', Casca);
  });

  afterEach(() => conferirRequisicoes(http));

  it('mostra o nome do usuário na barra do topo', () => {
    expect(texto(harness.fixture, '.nome-do-usuario')).toBe('ana');
  });

  it('o menu leva a Início, Transações, Contas e Categorias', () => {
    const links = Array.from(
      harness.fixture.nativeElement.querySelectorAll('mat-sidenav a'),
    ) as HTMLAnchorElement[];
    expect(links.map((a) => [a.textContent?.trim(), a.getAttribute('href')])).toEqual([
      ['Início', '/'],
      ['Transações', '/transacoes'],
      ['Contas', '/contas'],
      ['Categorias', '/categorias'],
    ]);
  });

  it('Sair: chama o /logout e volta ao login', async () => {
    const botoes = Array.from(
      harness.fixture.nativeElement.querySelectorAll('mat-toolbar button'),
    ) as HTMLButtonElement[];
    botoes.find((botao) => botao.textContent?.includes('Sair'))!.click();

    http.expectOne(URL_LOGOUT).flush(null, { status: 204, statusText: 'No Content' });
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/login');
    expect(TestBed.inject(AutenticacaoService).autenticado()).toBe(false);
  });

  describe('no celular', () => {
    beforeEach(async () => {
      // Recria a tela fingindo uma tela estreita.
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          ...providersDeTeste(rotas),
          {
            provide: BreakpointObserver,
            useValue: { observe: () => of({ matches: true, breakpoints: {} }) },
          },
        ],
      });
      TestBed.runInInjectionContext(registrarIcones);
      http = TestBed.inject(HttpTestingController);
      logar(TestBed.inject(AutenticacaoService), http);
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/', Casca);
    });

    it('o menu começa fechado, abre pelo botão ☰ e fecha ao escolher uma tela', async () => {
      const menu = harness.fixture.nativeElement.querySelector('mat-sidenav') as HTMLElement;
      expect(menu.classList).not.toContain('mat-drawer-opened');

      (
        harness.fixture.nativeElement.querySelector('[aria-label="Abrir o menu"]') as HTMLElement
      ).click();
      await harness.fixture.whenStable();
      expect(menu.classList).toContain('mat-drawer-opened');

      (menu.querySelector('a') as HTMLElement).click();
      await harness.fixture.whenStable();
      expect(menu.classList).not.toContain('mat-drawer-opened');
    });
  });
});
