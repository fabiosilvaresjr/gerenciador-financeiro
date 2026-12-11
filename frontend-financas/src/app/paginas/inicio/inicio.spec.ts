import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { logar, providersDeTeste } from '../../../testes/apoio';
import { AutenticacaoService } from '../../core/autenticacao/autenticacao.service';
import { botao } from '../../../testes/telas';
import { Inicio } from './inicio';

describe('Inicio', () => {
  it('cumprimenta o usuário logado', async () => {
    TestBed.configureTestingModule({ providers: providersDeTeste() });
    logar(TestBed.inject(AutenticacaoService), TestBed.inject(HttpTestingController));

    const fixture = TestBed.createComponent(Inicio);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('h1').textContent).toBe('Olá, ana!');
  });

  it('leva ao lançamento e às transações do mês (até existir o dashboard)', async () => {
    TestBed.configureTestingModule({ providers: providersDeTeste() });
    logar(TestBed.inject(AutenticacaoService), TestBed.inject(HttpTestingController));
    const fixture = TestBed.createComponent(Inicio);
    await fixture.whenStable();

    expect(botao('Lançar transação').getAttribute('href')).toBe('/transacoes/nova');
    expect(botao('Ver as transações do mês').getAttribute('href')).toBe('/transacoes');
  });
});
