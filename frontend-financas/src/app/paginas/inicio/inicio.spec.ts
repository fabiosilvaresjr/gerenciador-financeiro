import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { logar, providersDeTeste } from '../../../testes/apoio';
import { AutenticacaoService } from '../../core/autenticacao/autenticacao.service';
import { Inicio } from './inicio';

describe('Inicio', () => {
  it('cumprimenta o usuário logado', async () => {
    TestBed.configureTestingModule({ providers: providersDeTeste() });
    logar(TestBed.inject(AutenticacaoService), TestBed.inject(HttpTestingController));

    const fixture = TestBed.createComponent(Inicio);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('h1').textContent).toBe('Olá, ana!');
  });
});
