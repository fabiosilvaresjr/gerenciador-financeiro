import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  conferirRequisicoes,
  corpoDeErro,
  providersDeTeste,
  TelaVazia,
} from '../../../testes/apoio';
import {
  abrirSelecao,
  botao,
  clicar,
  escolher,
  opcoesAbertas,
  texto,
  textos,
} from '../../../testes/telas';
import { registrarIcones } from '../../core/icones';
import { Categoria } from '../../dados/categorias';
import { Conta } from '../../dados/contas';
import { ResumoDoMes } from '../../dados/resumo';
import { Transacao } from '../../dados/transacoes';
import { ListaDeTransacoes } from './lista-de-transacoes';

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

function categoria(id: number, nome: string, dados: Partial<Categoria> = {}): Categoria {
  return { id, nome, arquivada: false, semCategoria: false, ...dados };
}

const ALIMENTACAO = categoria(10, 'Alimentação');
const SALARIO = categoria(11, 'Salário');
const CATEGORIAS = [
  categoria(12, 'Sem categoria', { semCategoria: true }),
  SALARIO,
  categoria(13, 'Academia', { arquivada: true }),
  ALIMENTACAO,
];

const resumida = (c: Conta) => ({ id: c.id, nome: c.nome, tipo: c.tipo });

function despesa(
  id: number,
  data: string,
  valor: number,
  dados: Partial<Transacao> = {},
): Transacao {
  return {
    id,
    descricao: `Despesa ${id}`,
    valor,
    data,
    tipo: 'DESPESA',
    categoria: ALIMENTACAO,
    conta: resumida(CARTEIRA),
    contaDestino: null,
    foraDoSaldo: false,
    ...dados,
  };
}

function receita(id: number, data: string, valor: number): Transacao {
  return despesa(id, data, valor, {
    descricao: `Receita ${id}`,
    tipo: 'RECEITA',
    categoria: SALARIO,
    conta: resumida(BANCO),
  });
}

function transferencia(id: number, data: string, valor: number): Transacao {
  return despesa(id, data, valor, {
    descricao: 'Pagamento da fatura',
    tipo: 'TRANSFERENCIA',
    categoria: null,
    conta: resumida(BANCO),
    contaDestino: resumida(NUBANK),
  });
}

function resumo(dados: Partial<ResumoDoMes> = {}): ResumoDoMes {
  return {
    mes: '2026-06',
    contaId: null,
    totalReceitas: 0,
    totalDespesas: 0,
    resultado: 0,
    despesasPorCategoria: [],
    saldoAtual: 0,
    ...dados,
  };
}

describe('ListaDeTransacoes', () => {
  const rotas: Routes = [
    { path: 'transacoes', component: ListaDeTransacoes },
    { path: 'transacoes/nova', component: TelaVazia },
    { path: 'transacoes/:id/editar', component: TelaVazia },
  ];
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    // "Hoje" = segunda-feira, 15/06/2026, ao meio-dia em Brasília.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-15T15:00:00Z'));
    TestBed.configureTestingModule({ providers: providersDeTeste(rotas) });
    TestBed.runInInjectionContext(registrarIcones);
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    vi.useRealTimers();
    conferirRequisicoes(http);
  });

  function pedidoDaLista(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/transacoes');
  }

  function pedidoDoResumo(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === '/api/resumo');
  }

  /** Abre a tela e responde as contas e as categorias (dos filtros). */
  async function abrir(url = '/transacoes'): Promise<void> {
    await harness.navigateByUrl(url);
    http.expectOne({ method: 'GET', url: '/api/contas' }).flush(CONTAS);
    const categorias = http.expectOne((r) => r.url === '/api/categorias');
    expect(categorias.request.urlWithParams).toBe('/api/categorias?incluirArquivadas=true');
    categorias.flush(CATEGORIAS);
  }

  /** Navega dentro da mesma tela (o componente é reaproveitado: contas e categorias já vieram). */
  async function navegar(endereco: string): Promise<void> {
    await harness.navigateByUrl(endereco);
  }

  async function responder(transacoes: Transacao[], doResumo: ResumoDoMes = resumo()) {
    pedidoDaLista().flush(transacoes);
    pedidoDoResumo().flush(doResumo);
    await harness.fixture.whenStable();
  }

  function setinha(rotulo: string): HTMLElement {
    return harness.routeNativeElement!.querySelector(`[aria-label="${rotulo}"]`) as HTMLElement;
  }

  function url(): string {
    return TestBed.inject(Router).url;
  }

  /** O Intl põe um espaço não separável depois do "R$". */
  function reais(valores: string[]): string[] {
    return valores.map((v) => v.replace('R$ ', 'R$\u00a0'));
  }

  describe('mês e navegação', () => {
    it('sem ?mes=, abre o mês atual; lista e totais pedidos para ele', async () => {
      await abrir();
      expect(pedidoDaLista().request.urlWithParams).toBe('/api/transacoes?mes=2026-06');
      expect(pedidoDoResumo().request.urlWithParams).toBe('/api/resumo?mes=2026-06');
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '.nome-do-mes')).toBe('junho de 2026');
    });

    it('o mês atual é o do fuso local: 30/06 às 22h em Brasília ainda é junho', async () => {
      vi.setSystemTime(new Date('2026-07-01T01:00:00Z'));
      await abrir();
      expect(pedidoDaLista().request.urlWithParams).toBe('/api/transacoes?mes=2026-06');
      pedidoDoResumo().flush(resumo());
    });

    it('anterior e próximo mudam o ?mes= e buscam de novo (com a virada do ano)', async () => {
      await abrir('/transacoes?mes=2026-01');
      await responder([]);

      await clicar(harness.fixture, setinha('Mês anterior'));
      expect(url()).toBe('/transacoes?mes=2025-12');
      expect(pedidoDaLista().request.urlWithParams).toBe('/api/transacoes?mes=2025-12');
      pedidoDoResumo().flush(resumo());
      await harness.fixture.whenStable();

      await clicar(harness.fixture, setinha('Próximo mês'));
      expect(url()).toBe('/transacoes?mes=2026-01');
      await responder([]);
    });

    it('"Mês atual" só aparece fora do mês atual, e leva a ele mantendo os filtros', async () => {
      await abrir();
      await responder([]);
      expect(() => botao('Mês atual')).toThrow();

      await navegar('/transacoes?mes=2026-03&contaId=2');
      await responder([]);
      await clicar(harness.fixture, botao('Mês atual'));
      expect(url()).toBe('/transacoes?mes=2026-06&contaId=2');
      await responder([]);
    });

    it('?mes= inválido na URL cai no mês atual', async () => {
      await abrir('/transacoes?mes=2026-13');
      expect(pedidoDaLista().request.urlWithParams).toBe('/api/transacoes?mes=2026-06');
      pedidoDoResumo().flush(resumo());
    });

    it('trocar de mês rápido descarta a resposta do mês que ficou para trás', async () => {
      await abrir();
      await responder([]);
      const anterior = setinha('Mês anterior');
      await clicar(harness.fixture, anterior); // maio
      const maio = pedidoDaLista();
      pedidoDoResumo().flush(resumo());
      await clicar(harness.fixture, anterior); // abril
      expect(maio.cancelled).toBe(true);
      pedidoDaLista().flush([despesa(1, '2026-04-10', 5)]);
      pedidoDoResumo().flush(resumo());
      await harness.fixture.whenStable();
      expect(textos(harness.fixture, '.descricao')).toEqual(['Despesa 1']);
    });
  });

  describe('filtros', () => {
    it('conta: vai para a URL e para a lista E para o resumo', async () => {
      await abrir();
      await responder([]);
      await escolher(harness.fixture, 'contaId', 'Banco');
      expect(url()).toBe('/transacoes?mes=2026-06&contaId=2');
      expect(pedidoDaLista().request.urlWithParams).toBe('/api/transacoes?mes=2026-06&contaId=2');
      expect(pedidoDoResumo().request.urlWithParams).toBe('/api/resumo?mes=2026-06&contaId=2');
      await harness.fixture.whenStable();
    });

    it('categoria: vai para a lista, mas não para o resumo (que não filtra por categoria)', async () => {
      await abrir();
      await responder([]);
      await escolher(harness.fixture, 'categoriaId', 'Alimentação');
      expect(url()).toBe('/transacoes?mes=2026-06&categoriaId=10');
      expect(pedidoDaLista().request.urlWithParams).toBe(
        '/api/transacoes?mes=2026-06&categoriaId=10',
      );
      expect(pedidoDoResumo().request.urlWithParams).toBe('/api/resumo?mes=2026-06');
      await harness.fixture.whenStable();
    });

    it('"Todas" tira o filtro', async () => {
      await abrir('/transacoes?mes=2026-06&contaId=2');
      await responder([]);
      await escolher(harness.fixture, 'contaId', 'Todas');
      expect(url()).toBe('/transacoes?mes=2026-06');
      await responder([]);
    });

    it('opções em ordem; categorias com as arquivadas marcadas e a "Sem categoria" por último', async () => {
      await abrir();
      await responder([]);
      await abrirSelecao(harness.fixture, 'contaId');
      expect(opcoesAbertas().map((o) => o.textContent?.trim())).toEqual([
        'Todas',
        'Banco',
        'Carteira',
        'Nubank',
      ]);
      (opcoesAbertas()[0] as HTMLElement).click();
      await harness.fixture.whenStable();

      await abrirSelecao(harness.fixture, 'categoriaId');
      expect(opcoesAbertas().map((o) => o.textContent?.trim())).toEqual([
        'Todas',
        'Academia (arquivada)',
        'Alimentação',
        'Salário',
        'Sem categoria',
      ]);
      (opcoesAbertas()[0] as HTMLElement).click();
      await harness.fixture.whenStable();
    });

    it('os filtros da URL aparecem escolhidos', async () => {
      await abrir('/transacoes?mes=2026-06&contaId=3&categoriaId=13');
      await responder([]);
      const escolhido = (campo: string) =>
        texto(harness.fixture, `mat-select[formControlName="${campo}"] .mat-mdc-select-value`);
      expect(escolhido('contaId')).toBe('Nubank');
      expect(escolhido('categoriaId')).toBe('Academia (arquivada)');
    });

    it('conta ou categoria do filtro que não existe (404): explica e oferece limpar', async () => {
      await abrir('/transacoes?mes=2026-05&contaId=99');
      pedidoDaLista().flush(corpoDeErro(404, 'Conta não encontrada com o ID: 99'), {
        status: 404,
        statusText: 'Not Found',
      });
      pedidoDoResumo().flush(corpoDeErro(404, 'Conta não encontrada com o ID: 99'), {
        status: 404,
        statusText: 'Not Found',
      });
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '[role="alert"] p')).toBe(
        'A conta ou a categoria deste filtro não existe mais.',
      );
      await clicar(harness.fixture, botao('Limpar filtros'));
      expect(url()).toBe('/transacoes?mes=2026-05');
      await responder([]);
    });
  });

  describe('totais', () => {
    it('vêm do /api/resumo, mesmo que a lista some outra coisa (o front não soma)', async () => {
      await abrir();
      await responder(
        [receita(1, '2026-06-10', 10), despesa(2, '2026-06-10', 20)],
        resumo({ totalReceitas: 5000, totalDespesas: 1234.5, resultado: 3765.5 }),
      );
      expect(textos(harness.fixture, '.rotulo-do-total')).toEqual([
        'Receitas',
        'Despesas',
        'Resultado',
      ]);
      expect(textos(harness.fixture, '.valor-do-total')).toEqual(
        reais(['R$ 5.000,00', 'R$ 1.234,50', 'R$ 3.765,50']),
      );
      expect(harness.fixture.nativeElement.querySelector('.resultado.saida')).toBeNull();
    });

    it('resultado negativo em vermelho', async () => {
      await abrir();
      await responder([], resumo({ totalDespesas: 100, resultado: -100 }));
      expect(textos(harness.fixture, '.resultado.saida')).toEqual(reais(['-R$ 100,00']));
    });

    it('legendas: categoria → "todas as categorias"; conta → transferências fora', async () => {
      await abrir();
      await responder([]);
      expect(texto(harness.fixture, '.legenda-categoria')).toBeNull();
      expect(texto(harness.fixture, '.legenda-transferencias')).toBeNull();

      await navegar('/transacoes?mes=2026-06&categoriaId=10');
      await responder([]);
      expect(texto(harness.fixture, '.legenda-categoria')).toBe(
        'Totais do mês, todas as categorias.',
      );
      expect(texto(harness.fixture, '.legenda-transferencias')).toBeNull();

      await navegar('/transacoes?mes=2026-06&contaId=2');
      await responder([]);
      expect(texto(harness.fixture, '.legenda-categoria')).toBeNull();
      expect(texto(harness.fixture, '.legenda-transferencias')).toBe(
        'Transferências não entram nos totais.',
      );
    });

    it('falha no resumo não esconde a lista', async () => {
      await abrir();
      pedidoDaLista().flush([despesa(1, '2026-06-10', 5)]);
      pedidoDoResumo().flush(corpoDeErro(500, 'x'), { status: 500, statusText: 'Erro' });
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '.totais')).toBe('Não foi possível carregar os totais do mês.');
      expect(textos(harness.fixture, '.descricao')).toEqual(['Despesa 1']);
    });
  });

  describe('lista', () => {
    it('agrupa por dia, na ordem da API: Hoje, Ontem, dia da semana; outro ano com o ano', async () => {
      await abrir();
      await responder([
        despesa(5, '2026-06-15', 1),
        despesa(4, '2026-06-15', 2),
        despesa(3, '2026-06-14', 3),
        despesa(2, '2026-06-08', 4),
        despesa(1, '2025-12-31', 5),
      ]);
      expect(textos(harness.fixture, '.cabecalho-do-dia')).toEqual([
        'Hoje',
        'Ontem',
        'seg., 8 de jun.',
        'qua., 31 de dez. de 2025',
      ]);
      const porDia = Array.from(
        harness.fixture.nativeElement.querySelectorAll('.dia') as NodeListOf<HTMLElement>,
      ).map((dia) => dia.querySelectorAll('.transacao').length);
      expect(porDia).toEqual([2, 1, 1, 1]);
      expect(textos(harness.fixture, '.descricao')).toEqual([
        'Despesa 5',
        'Despesa 4',
        'Despesa 3',
        'Despesa 2',
        'Despesa 1',
      ]);
    });

    it('receita com "+", despesa com "−"; categoria e conta embaixo da descrição', async () => {
      await abrir();
      await responder([receita(1, '2026-06-10', 5000), despesa(2, '2026-06-10', 12.5)]);
      expect(textos(harness.fixture, '.descricao')).toEqual(['Receita 1', 'Despesa 2']);
      expect(textos(harness.fixture, '.detalhe')).toEqual([
        'Salário · Banco',
        'Alimentação · Carteira',
      ]);
      expect(textos(harness.fixture, '.valor.entrada')).toEqual(reais(['+ R$ 5.000,00']));
      expect(textos(harness.fixture, '.valor.saida')).toEqual(reais(['− R$ 12,50']));
    });

    it('transferência sem filtro de conta: sem sinal, com origem → destino', async () => {
      await abrir();
      await responder([transferencia(1, '2026-06-10', 300)]);
      expect(textos(harness.fixture, '.detalhe')).toEqual(['⇄ Banco → Nubank']);
      expect(textos(harness.fixture, '.valor')).toEqual(reais(['R$ 300,00']));
      expect(
        harness.fixture.nativeElement.querySelector('.valor.entrada, .valor.saida'),
      ).toBeNull();
    });

    it('transferência vendo uma conta: "−" na origem, "+" no destino (o pagamento do cartão)', async () => {
      await abrir('/transacoes?mes=2026-06&contaId=2');
      await responder([transferencia(1, '2026-06-10', 300)]);
      expect(textos(harness.fixture, '.valor.saida')).toEqual(reais(['− R$ 300,00']));

      await navegar('/transacoes?mes=2026-06&contaId=3');
      await responder([transferencia(1, '2026-06-10', 300)]);
      expect(textos(harness.fixture, '.valor.entrada')).toEqual(reais(['+ R$ 300,00']));
    });

    it('fora do saldo: aviso na linha (na transferência, "de uma das contas")', async () => {
      await abrir();
      await responder([
        despesa(2, '2026-06-10', 1, { foraDoSaldo: true }),
        { ...transferencia(1, '2026-06-10', 2), foraDoSaldo: true },
        despesa(3, '2026-06-10', 3),
      ]);
      expect(textos(harness.fixture, '.fora-do-saldo')).toEqual([
        '⚠ fora do saldo (data anterior ao saldo inicial)',
        '⚠ fora do saldo de uma das contas (data anterior ao saldo inicial)',
      ]);
    });

    it('cada linha abre a edição, e "Nova transação" leva os filtros', async () => {
      await abrir('/transacoes?mes=2026-05&contaId=2');
      await responder([despesa(7, '2026-05-10', 1)]);
      const linha = harness.fixture.nativeElement.querySelector('.transacao') as HTMLAnchorElement;
      expect(linha.getAttribute('href')).toBe('/transacoes/7/editar?mes=2026-05&contaId=2');
      expect(botao('Nova transação').getAttribute('href')).toBe(
        '/transacoes/nova?mes=2026-05&contaId=2',
      );
      const flutuante = harness.fixture.nativeElement.querySelector(
        '.botao-flutuante',
      ) as HTMLAnchorElement;
      expect(flutuante.getAttribute('aria-label')).toBe('Nova transação');
      expect(flutuante.getAttribute('href')).toBe('/transacoes/nova?mes=2026-05&contaId=2');
    });

    it('mês vazio', async () => {
      await abrir('/transacoes?mes=2026-02');
      await responder([]);
      expect(texto(harness.fixture, '.estado-da-lista p')).toBe(
        'Nenhuma transação em fevereiro de 2026.',
      );
    });

    it('falha ao carregar: "Tentar de novo" busca de novo', async () => {
      await abrir();
      pedidoDaLista().error(new ProgressEvent('error'));
      pedidoDoResumo().error(new ProgressEvent('error'));
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '[role="alert"] p')).toBe(
        'Não foi possível carregar as transações.',
      );
      await clicar(harness.fixture, botao('Tentar de novo'));
      await responder([despesa(1, '2026-06-10', 5)]);
      expect(textos(harness.fixture, '.descricao')).toEqual(['Despesa 1']);
    });
  });

  describe('modo período (link do aviso "fora do saldo")', () => {
    it('lista até a data, sem mês e sem totais; "Ver o mês atual" volta ao mês com a conta', async () => {
      await abrir('/transacoes?contaId=1&ate=2026-05-31');
      expect(pedidoDaLista().request.urlWithParams).toBe(
        '/api/transacoes?ate=2026-05-31&contaId=1',
      );
      http.expectNone((r) => r.url === '/api/resumo');
      await harness.fixture.whenStable();

      expect(textos(harness.fixture, '.faixa-do-periodo p')).toEqual([
        'Transações até 31/05/2026 (antes do saldo inicial da conta Carteira)',
      ]);
      expect(harness.fixture.nativeElement.querySelector('.navegacao-do-mes')).toBeNull();
      expect(harness.fixture.nativeElement.querySelector('.totais')).toBeNull();

      await clicar(harness.fixture, botao('Ver o mês atual'));
      expect(url()).toBe('/transacoes?mes=2026-06&contaId=1');
      await responder([]);
    });

    it('os links de nova e de editar levam o período', async () => {
      await abrir('/transacoes?contaId=1&ate=2026-05-31');
      pedidoDaLista().flush([despesa(7, '2026-05-02', 1, { foraDoSaldo: true })]);
      await harness.fixture.whenStable();
      const linha = harness.fixture.nativeElement.querySelector('.transacao') as HTMLAnchorElement;
      expect(linha.getAttribute('href')).toBe('/transacoes/7/editar?ate=2026-05-31&contaId=1');
    });
  });
});
