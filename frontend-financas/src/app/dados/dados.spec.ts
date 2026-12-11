import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { conferirRequisicoes, providersDeTeste } from '../../testes/apoio';
import { CategoriasService } from './categorias';
import { ContasService, TIPOS_DE_CONTA, rotuloDoTipo } from './contas';
import { ResumoService } from './resumo';
import { DadosDaTransacao, TransacoesService } from './transacoes';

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

describe('TransacoesService', () => {
  let http: HttpTestingController;
  let transacoes: TransacoesService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: providersDeTeste() });
    http = TestBed.inject(HttpTestingController);
    transacoes = TestBed.inject(TransacoesService);
  });

  afterEach(() => conferirRequisicoes(http));

  it('usa as rotas e os métodos da API; o valor vai como texto', () => {
    const dados: DadosDaTransacao = {
      descricao: 'Mercado',
      valor: '1234.56',
      data: '2026-06-15',
      tipo: 'DESPESA',
      categoriaId: null,
      contaId: 1,
      contaDestinoId: null,
    };
    transacoes.buscar(3).subscribe();
    transacoes.criar(dados).subscribe();
    transacoes.atualizar(3, dados).subscribe();
    transacoes.excluir(3).subscribe();

    expect(http.expectOne({ method: 'GET', url: '/api/transacoes/3' })).toBeTruthy();
    expect(http.expectOne({ method: 'POST', url: '/api/transacoes' }).request.body).toEqual(dados);
    expect(http.expectOne({ method: 'PUT', url: '/api/transacoes/3' }).request.body).toEqual(dados);
    expect(http.expectOne({ method: 'DELETE', url: '/api/transacoes/3' })).toBeTruthy();
  });

  it('listar manda só os filtros presentes', () => {
    transacoes.listar({ mes: '2026-06', contaId: 2 }).subscribe();
    transacoes.listar({ ate: '2026-05-31', categoriaId: 4 }).subscribe();
    transacoes.listar({}).subscribe();
    const pedidos = http.match((r) => r.url === '/api/transacoes');
    expect(pedidos.map((p) => p.request.urlWithParams)).toEqual([
      '/api/transacoes?mes=2026-06&contaId=2',
      '/api/transacoes?ate=2026-05-31&categoriaId=4',
      '/api/transacoes',
    ]);
    pedidos.forEach((p) => p.flush([]));
  });
});

describe('ResumoService', () => {
  let http: HttpTestingController;
  let resumo: ResumoService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: providersDeTeste() });
    http = TestBed.inject(HttpTestingController);
    resumo = TestBed.inject(ResumoService);
  });

  afterEach(() => conferirRequisicoes(http));

  it('pede o mês, e a conta só quando há uma', () => {
    resumo.doMes('2026-06').subscribe();
    resumo.doMes('2026-06', 3).subscribe();
    const pedidos = http.match((r) => r.url === '/api/resumo');
    expect(pedidos.map((p) => p.request.urlWithParams)).toEqual([
      '/api/resumo?mes=2026-06',
      '/api/resumo?mes=2026-06&contaId=3',
    ]);
    pedidos.forEach((p) => p.flush({}));
  });
});
