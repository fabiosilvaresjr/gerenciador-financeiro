import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { conferirRequisicoes, providersDeTeste } from '../../testes/apoio';
import { CategoriasService } from './categorias';
import { ContasService, TIPOS_DE_CONTA, rotuloDoTipo } from './contas';

describe('ContasService', () => {
  let http: HttpTestingController;
  let contas: ContasService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: providersDeTeste() });
    http = TestBed.inject(HttpTestingController);
    contas = TestBed.inject(ContasService);
  });

  afterEach(() => conferirRequisicoes(http));

  it('usa as rotas e os métodos da API; o saldo vai como texto', () => {
    const dados = {
      nome: 'Nubank',
      tipo: 'CARTAO_CREDITO' as const,
      saldoInicial: '-1500.00',
      dataSaldoInicial: '2026-06-01',
    };
    contas.listar().subscribe();
    contas.buscar(3).subscribe();
    contas.criar(dados).subscribe();
    contas.atualizar(3, dados).subscribe();
    contas.excluir(3).subscribe();

    expect(http.expectOne({ method: 'GET', url: '/api/contas' })).toBeTruthy();
    expect(http.expectOne({ method: 'GET', url: '/api/contas/3' })).toBeTruthy();
    expect(http.expectOne({ method: 'POST', url: '/api/contas' }).request.body).toEqual(dados);
    expect(http.expectOne({ method: 'PUT', url: '/api/contas/3' }).request.body).toEqual(dados);
    expect(http.expectOne({ method: 'DELETE', url: '/api/contas/3' })).toBeTruthy();
  });

  it('os 5 tipos têm nome em português, inclusive o cartão de crédito', () => {
    expect(TIPOS_DE_CONTA.map((t) => t.valor)).toEqual([
      'CORRENTE',
      'CARTEIRA',
      'POUPANCA',
      'INVESTIMENTO',
      'CARTAO_CREDITO',
    ]);
    expect(rotuloDoTipo('CARTAO_CREDITO')).toBe('Cartão de crédito');
    expect(rotuloDoTipo('POUPANCA')).toBe('Poupança');
  });
});

describe('CategoriasService', () => {
  let http: HttpTestingController;
  let categorias: CategoriasService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: providersDeTeste() });
    http = TestBed.inject(HttpTestingController);
    categorias = TestBed.inject(CategoriasService);
  });

  afterEach(() => conferirRequisicoes(http));

  it('lista só as ativas por padrão e todas com incluirArquivadas=true', () => {
    categorias.listar(false).subscribe();
    categorias.listar(true).subscribe();
    const [ativas, todas] = http.match((r) => r.url === '/api/categorias');
    expect(ativas.request.urlWithParams).toBe('/api/categorias');
    expect(todas.request.urlWithParams).toBe('/api/categorias?incluirArquivadas=true');
  });

  it('usa as rotas e os métodos da API', () => {
    categorias.criar('Viagem').subscribe();
    categorias.renomear(4, 'Viagens').subscribe();
    categorias.arquivar(4).subscribe();
    categorias.desarquivar(4).subscribe();
    categorias.excluir(4).subscribe();

    expect(http.expectOne({ method: 'POST', url: '/api/categorias' }).request.body).toEqual({
      nome: 'Viagem',
    });
    expect(http.expectOne({ method: 'PUT', url: '/api/categorias/4' }).request.body).toEqual({
      nome: 'Viagens',
    });
    expect(http.expectOne({ method: 'PATCH', url: '/api/categorias/4/arquivar' })).toBeTruthy();
    expect(http.expectOne({ method: 'PATCH', url: '/api/categorias/4/desarquivar' })).toBeTruthy();
    expect(http.expectOne({ method: 'DELETE', url: '/api/categorias/4' })).toBeTruthy();
  });
});
