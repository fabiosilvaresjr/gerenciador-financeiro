import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  AvisosFalsos,
  conferirRequisicoes,
  corpoDeErro,
  logar,
  providersDeTeste,
  TelaVazia,
} from '../../../testes/apoio';
import { botao, clicar, escolher, texto, textos } from '../../../testes/telas';
import { AutenticacaoService } from '../../core/autenticacao/autenticacao.service';
import { AvisosService } from '../../core/erros/avisos.service';
import { registrarIcones } from '../../core/icones';
import { Conta } from '../../dados/contas';
import { DespesaDaCategoria, ResumoDoMes } from '../../dados/resumo';
import { Inicio } from './inicio';

function conta(id: number, nome: string, dados: Partial<Conta> = {}): Conta {
  return {
    id,
    nome,
    tipo: 'CORRENTE',
    saldoInicial: 0,
    dataSaldoInicial: '2026-01-01',
    saldoAtual: 0,
    transacoesForaDoSaldo: 0,
    ...dados,
  };
}

const CARTEIRA = conta(1, 'Carteira', { tipo: 'CARTEIRA' });
const BANCO = conta(2, 'Banco');
const NUBANK = conta(3, 'Nubank', { tipo: 'CARTAO_CREDITO' });
const CONTAS = [NUBANK, CARTEIRA, BANCO];

function despesa(id: number, nome: string, total: number, percentual: number): DespesaDaCategoria {
  return { categoria: { id, nome }, total, percentual };
}

/** Um mês com receita e despesa (sem isso, a tela mostra o estado "mês sem lançamentos"). */
function resumo(dados: Partial<ResumoDoMes> = {}): ResumoDoMes {
  return {
    mes: '2026-06',
    contaId: null,
    totalReceitas: 5000,
    totalDespesas: 800,
    resultado: 4200,
    despesasPorCategoria: [despesa(10, 'Alimentação', 800, 100)],
    saldoAtual: 4210.35,
    ...dados,
  };
}

const MES_VAZIO = resumo({
  totalReceitas: 0,
  totalDespesas: 0,
  resultado: 0,
  despesasPorCategoria: [],
});

describe('Inicio (dashboard)', () => {
  const rotas: Routes = [
    { path: '', component: Inicio },
    { path: 'transacoes', component: TelaVazia },
    { path: 'transacoes/nova', component: TelaVazia },
    { path: 'contas', component: TelaVazia },
  ];
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    // "Hoje" = 15/06/2026, ao meio-dia em Brasília.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-15T15:00:00Z'));
    TestBed.configureTestingModule({ providers: providersDeTeste(rotas) });
    TestBed.runInInjectionContext(registrarIcones);
    http = TestBed.inject(HttpTestingController);
    logar(TestBed.inject(AutenticacaoService), http);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    vi.useRealTimers();
    conferirRequisicoes(http);
  });

  function pedidoDoResumo(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/resumo');
  }

  /** Abre a tela, responde as contas e o resumo. */
  async function abrir(
    url = '/',
    doResumo: ResumoDoMes = resumo(),
    contas: Conta[] = CONTAS,
  ): Promise<TestRequest> {
    await harness.navigateByUrl(url);
    http.expectOne({ method: 'GET', url: '/api/contas' }).flush(contas);
    const pedido = pedidoDoResumo();
    pedido.flush(doResumo);
    await harness.fixture.whenStable();
    return pedido;
  }

  function el(seletor: string): HTMLElement | null {
    return harness.routeNativeElement!.querySelector(seletor);
  }

  function setinha(rotulo: string): HTMLElement {
    return el(`[aria-label="${rotulo}"]`)!;
  }

  function url(): string {
    return TestBed.inject(Router).url;
  }

  /** O Intl põe um espaço não separável depois do "R$". */
  function reais(valor: string): string {
    return valor.replace('R$ ', 'R$ ');
  }

  describe('resumo do mês', () => {
    it('cumprimenta e abre no mês atual, com o resumo de todas as contas', async () => {
      const pedido = await abrir();
      expect(pedido.request.urlWithParams).toBe('/api/resumo?mes=2026-06');
      expect(texto(harness.fixture, 'h1')).toBe('Olá, ana!');
      expect(texto(harness.fixture, '.nome-do-mes')).toBe('junho de 2026');
    });

    it('?mes= inválido cai no mês atual', async () => {
      const pedido = await abrir('/?mes=2026-13');
      expect(pedido.request.urlWithParams).toBe('/api/resumo?mes=2026-06');
    });

    it('mostra os valores exatamente como a API manda (não calcula nada)', async () => {
      // Resultado "impossível" de propósito: se a tela calculasse receitas − despesas, daria 70,00.
      await abrir(
        '/',
        resumo({ totalReceitas: 100, totalDespesas: 30, resultado: 999.99, saldoAtual: 1234.56 }),
      );
      expect(textos(harness.fixture, '.valor-do-total')).toEqual(
        ['R$ 100,00', 'R$ 30,00', 'R$ 999,99'].map(reais),
      );
      expect(texto(harness.fixture, '.rotulo-do-saldo')).toBe('Saldo hoje');
      expect(texto(harness.fixture, '.valor-do-saldo')).toBe(reais('R$ 1.234,56'));
      expect(el('.legenda-do-saldo')).toBeNull();
    });

    it('saldo e resultado negativos em vermelho', async () => {
      await abrir('/', resumo({ resultado: -50, saldoAtual: -10 }));
      expect(el('.valor-do-saldo')!.classList).toContain('saida');
      expect(el('.resultado')!.classList).toContain('saida');
    });

    it('fora do mês atual, avisa que o saldo é o de hoje', async () => {
      await abrir('/?mes=2026-04');
      expect(texto(harness.fixture, '.outro-mes')).toBe(
        'É o saldo de hoje, não o do fim de abril de 2026.',
      );
    });
  });

  describe('troca de mês', () => {
    it('as setas trocam o ?mes= mantendo a conta e pedem o resumo daquele mês', async () => {
      await abrir('/?mes=2026-01&contaId=2');

      await clicar(harness.fixture, setinha('Mês anterior'));
      expect(url()).toBe('/?mes=2025-12&contaId=2');
      expect(pedidoDoResumo().request.urlWithParams).toBe('/api/resumo?mes=2025-12&contaId=2');

      await clicar(harness.fixture, setinha('Próximo mês'));
      expect(url()).toBe('/?mes=2026-01&contaId=2');
      pedidoDoResumo().flush(resumo({ mes: '2026-01' }));
      await harness.fixture.whenStable();

      await clicar(harness.fixture, botao('Mês atual'));
      expect(url()).toBe('/?mes=2026-06&contaId=2');
      pedidoDoResumo().flush(resumo());
      await harness.fixture.whenStable();
      expect(() => botao('Mês atual')).toThrow();
    });

    it('trocar de mês rápido: a resposta do mês antigo é descartada', async () => {
      await abrir();
      await harness.navigateByUrl('/?mes=2026-05');
      const maio = pedidoDoResumo();
      await harness.navigateByUrl('/?mes=2026-04');
      expect(maio.cancelled).toBe(true);
      pedidoDoResumo().flush(resumo({ mes: '2026-04', saldoAtual: 44 }));
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '.nome-do-mes')).toBe('abril de 2026');
      expect(texto(harness.fixture, '.valor-do-saldo')).toBe(reais('R$ 44,00'));
    });
  });

  describe('filtro de conta', () => {
    it('escolher a conta muda a URL e pede o resumo dela; "Todas" volta ao consolidado', async () => {
      await abrir();
      await escolher(harness.fixture, 'contaId', 'Banco');
      expect(url()).toBe('/?mes=2026-06&contaId=2');
      pedidoDoResumo().flush(resumo({ contaId: 2 }));
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '.rotulo-do-saldo')).toBe('Saldo hoje · Banco');
      expect(texto(harness.fixture, '.legenda-dos-totais')).toBe(
        'Transferências não entram nos totais.',
      );

      await escolher(harness.fixture, 'contaId', 'Todas');
      expect(url()).toBe('/?mes=2026-06');
      expect(pedidoDoResumo().request.urlWithParams).toBe('/api/resumo?mes=2026-06');
    });

    it('o seletor lista as contas em ordem alfabética e já vem com a da URL', async () => {
      const pedido = await abrir('/?contaId=3');
      expect(pedido.request.urlWithParams).toBe('/api/resumo?mes=2026-06&contaId=3');
      expect(texto(harness.fixture, 'mat-select .mat-mdc-select-value')).toBe('Nubank');
    });

    it('cartão de crédito com saldo negativo: "fatura em aberto"', async () => {
      await abrir('/?contaId=3', resumo({ contaId: 3, saldoAtual: -500 }));
      expect(texto(harness.fixture, '.fatura')).toBe('fatura em aberto');
    });

    it('conta corrente negativa não fala em fatura', async () => {
      await abrir('/?contaId=2', resumo({ contaId: 2, saldoAtual: -500 }));
      expect(el('.fatura')).toBeNull();
    });

    it('conta do filtro que não existe: avisa e "Ver todas as contas" tira o filtro', async () => {
      await harness.navigateByUrl('/?mes=2026-05&contaId=99');
      http.expectOne('/api/contas').flush(CONTAS);
      pedidoDoResumo().flush(corpoDeErro(404, 'Conta não encontrada com o ID: 99'), {
        status: 404,
        statusText: 'Not Found',
      });
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '[role="alert"] p')).toBe('Esta conta não existe mais.');

      await clicar(harness.fixture, botao('Ver todas as contas'));
      expect(url()).toBe('/?mes=2026-05');
      expect(pedidoDoResumo().request.urlWithParams).toBe('/api/resumo?mes=2026-05');
    });
  });

  describe('despesas por categoria', () => {
    const CATEGORIAS = [
      // Fora de ordem de propósito: a tela não reordena, mostra como a API manda.
      despesa(11, 'Moradia', 300, 37.5),
      despesa(10, 'Alimentação', 450.5, 56.3),
      despesa(12, 'Lazer', 49.5, 6.2),
    ];

    it('na ordem da API, com o valor e o percentual em texto', async () => {
      // totalDespesas "errado" de propósito: se o front calculasse total ÷ totalDespesas, daria
      // 30,0 / 45,1 / 5,0 em vez dos percentuais da API.
      await abrir('/', resumo({ totalDespesas: 1000, despesasPorCategoria: CATEGORIAS }));
      expect(texto(harness.fixture, '#titulo-das-despesas')).toBe('Despesas por categoria');
      expect(textos(harness.fixture, '.nome-da-categoria')).toEqual([
        'Moradia',
        'Alimentação',
        'Lazer',
      ]);
      expect(textos(harness.fixture, '.valor-da-categoria')).toEqual(
        ['R$ 300,00', 'R$ 450,50', 'R$ 49,50'].map(reais),
      );
      expect(textos(harness.fixture, '.percentual')).toEqual([
        '37,5% das despesas',
        '56,3% das despesas',
        '6,2% das despesas',
      ]);
    });

    it('a largura da barra é o percentual da API, direto', async () => {
      await abrir('/', resumo({ despesasPorCategoria: CATEGORIAS }));
      const barras = Array.from(
        harness.routeNativeElement!.querySelectorAll<HTMLElement>('.barra'),
      );
      expect(barras.map((b) => b.style.width)).toEqual(['37.5%', '56.3%', '6.2%']);
    });

    it('uma categoria que arredondou para 0,0% ainda tem uma barra visível', async () => {
      await abrir(
        '/',
        resumo({
          despesasPorCategoria: [despesa(10, 'Mercado', 1000, 100), despesa(13, 'Café', 0.01, 0)],
        }),
      );
      expect(textos(harness.fixture, '.percentual')).toEqual([
        '100,0% das despesas',
        '0,0% das despesas',
      ]);
      const cafe = harness.routeNativeElement!.querySelectorAll<HTMLElement>('.barra')[1];
      expect(cafe.style.width).toBe('0%');
      expect(cafe.style.minWidth).toBe('4px');
    });

    it('a barra é só desenho (aria-hidden); o texto do item diz nome, valor e percentual', async () => {
      await abrir('/', resumo({ despesasPorCategoria: CATEGORIAS }));
      const itens = harness.routeNativeElement!.querySelectorAll<HTMLElement>('.categoria');
      for (const trilho of Array.from(
        harness.routeNativeElement!.querySelectorAll<HTMLElement>('.trilho'),
      )) {
        expect(trilho.getAttribute('aria-hidden')).toBe('true');
      }
      const textoDoLink = (itens[0].textContent ?? '').replace(/\s+/g, ' ').trim();
      expect(textoDoLink).toBe('Moradia R$ 300,00 37,5% das despesas');
    });

    it('cada categoria leva às transações dela, no mês e na conta da tela', async () => {
      await abrir('/?mes=2026-04&contaId=2', resumo({ despesasPorCategoria: CATEGORIAS }));
      const links = Array.from(
        harness.routeNativeElement!.querySelectorAll<HTMLElement>('.categoria'),
      ).map((a) => a.getAttribute('href'));
      expect(links).toEqual([
        '/transacoes?mes=2026-04&contaId=2&categoriaId=11',
        '/transacoes?mes=2026-04&contaId=2&categoriaId=10',
        '/transacoes?mes=2026-04&contaId=2&categoriaId=12',
      ]);
    });

    it('mês com receita e sem despesa: "Nenhuma despesa", com os totais', async () => {
      await abrir('/', resumo({ totalDespesas: 0, resultado: 5000, despesasPorCategoria: [] }));
      expect(texto(harness.fixture, '.sem-despesas')).toBe('Nenhuma despesa em junho de 2026.');
      expect(el('.totais')).not.toBeNull();
    });
  });

  describe('estados vazios (primeiro uso)', () => {
    it('sem nenhuma conta: "Crie sua primeira conta" com o link para Contas, e nada mais', async () => {
      await abrir('/', MES_VAZIO, []);
      expect(texto(harness.fixture, '.primeiro-uso h2')).toBe('Crie sua primeira conta');
      expect(botao('Ir para Contas').getAttribute('href')).toBe('/contas');
      expect(el('.navegacao-do-mes')).toBeNull();
      expect(el('.saldo')).toBeNull();
      expect(el('.botao-flutuante')).toBeNull();
      expect(() => botao('Lançar transação')).toThrow();
    });

    it('com conta, mas sem receita nem despesa no mês: estado próprio, com o lançamento', async () => {
      await abrir('/', MES_VAZIO);
      expect(texto(harness.fixture, '.mes-sem-lancamentos h2')).toBe(
        'Nenhuma receita ou despesa em junho de 2026',
      );
      expect(texto(harness.fixture, '.mes-sem-lancamentos p')).toBe(
        'Lance o primeiro gasto ou o salário do mês: os totais e as despesas por categoria aparecem aqui.',
      );
      const lancar = el('.mes-sem-lancamentos a')!;
      expect(lancar.textContent?.trim()).toBe('Lançar transação');
      expect(lancar.getAttribute('href')).toBe('/transacoes/nova?origem=inicio&mes=2026-06');
      // O saldo continua (pode haver saldo inicial); totais e categorias, não.
      expect(el('.saldo')).not.toBeNull();
      expect(el('.totais')).toBeNull();
      expect(el('.despesas')).toBeNull();
    });

    it('mês vazio em outro mês e com conta: o texto diz isso', async () => {
      await abrir('/?mes=2026-03&contaId=2', MES_VAZIO);
      expect(texto(harness.fixture, '.mes-sem-lancamentos h2')).toBe(
        'Nenhuma receita ou despesa em março de 2026 nesta conta',
      );
      expect(texto(harness.fixture, '.mes-sem-lancamentos p')).toBe(
        'Escolha outro mês ou lance uma transação neste.',
      );
    });

    it('só receita, sem despesa, NÃO é mês vazio', async () => {
      await abrir('/', resumo({ totalDespesas: 0, despesasPorCategoria: [] }));
      expect(el('.mes-sem-lancamentos')).toBeNull();
    });

    it('só despesa, sem receita, NÃO é mês vazio', async () => {
      await abrir('/', resumo({ totalReceitas: 0 }));
      expect(el('.mes-sem-lancamentos')).toBeNull();
    });
  });

  describe('atalhos', () => {
    it('"Lançar transação" e o botão + abrem o formulário com origem=inicio, o mês e a conta', async () => {
      await abrir('/?mes=2026-04&contaId=2');
      const esperado = '/transacoes/nova?origem=inicio&mes=2026-04&contaId=2';
      expect(botao('Lançar transação').getAttribute('href')).toBe(esperado);
      expect(el('.botao-flutuante')!.getAttribute('href')).toBe(esperado);
    });

    it('"Ver as transações do mês" abre a lista no mesmo mês e conta', async () => {
      await abrir('/?mes=2026-04&contaId=2');
      expect(botao('Ver as transações do mês').getAttribute('href')).toBe(
        '/transacoes?mes=2026-04&contaId=2',
      );
    });
  });

  describe('falhas', () => {
    it('erro do servidor no resumo: "Tentar de novo" refaz o pedido', async () => {
      await harness.navigateByUrl('/');
      http.expectOne('/api/contas').flush(CONTAS);
      pedidoDoResumo().flush(corpoDeErro(500, 'x'), {
        status: 500,
        statusText: 'Server Error',
      });
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '[role="alert"] p')).toBe(
        'Não foi possível carregar o resumo do mês.',
      );
      expect((TestBed.inject(AvisosService) as unknown as AvisosFalsos).mensagens).toHaveLength(1);

      await clicar(harness.fixture, botao('Tentar de novo'));
      pedidoDoResumo().flush(resumo());
      await harness.fixture.whenStable();
      expect(el('[role="alert"]')).toBeNull();
      expect(el('.saldo')).not.toBeNull();
    });

    it('se as contas falham, o resumo aparece assim mesmo (seletor só com "Todas")', async () => {
      await harness.navigateByUrl('/');
      http
        .expectOne('/api/contas')
        .flush(corpoDeErro(500, 'x'), { status: 500, statusText: 'Server Error' });
      pedidoDoResumo().flush(resumo());
      await harness.fixture.whenStable();
      expect(el('.saldo')).not.toBeNull();
      expect(el('.primeiro-uso')).toBeNull();
    });
  });
});
