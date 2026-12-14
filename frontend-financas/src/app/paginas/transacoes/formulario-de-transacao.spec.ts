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
import {
  abrirSelecao,
  botao,
  clicar,
  dialogo,
  enviar,
  escolher,
  esperarDialogo,
  esperarDialogoFechar,
  opcoesAbertas,
  preencher,
  texto,
  textos,
} from '../../../testes/telas';
import { alteracoesNaoSalvasGuard } from '../../compartilhado/alteracoes-nao-salvas.guard';
import { CHAVE_CONTA_PADRAO } from '../../compartilhado/conta-padrao';
import { AutenticacaoService } from '../../core/autenticacao/autenticacao.service';
import { AvisosService } from '../../core/erros/avisos.service';
import { Categoria } from '../../dados/categorias';
import { Conta } from '../../dados/contas';
import { Transacao } from '../../dados/transacoes';
import { FormularioDeTransacao } from './formulario-de-transacao';

const URL_TRANSACOES = '/api/transacoes';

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

// A Carteira começa em 10/06: lançar antes disso fica fora do saldo dela.
const CARTEIRA = conta(1, 'Carteira', { tipo: 'CARTEIRA', dataSaldoInicial: '2026-06-10' });
const BANCO = conta(2, 'Banco');
const NUBANK = conta(3, 'Nubank', { tipo: 'CARTAO_CREDITO', dataSaldoInicial: '2026-06-12' });
const CONTAS = [NUBANK, CARTEIRA, BANCO];

function categoria(id: number, nome: string, dados: Partial<Categoria> = {}): Categoria {
  return { id, nome, arquivada: false, semCategoria: false, ...dados };
}

const SEM_CATEGORIA = categoria(12, 'Sem categoria', { semCategoria: true });
const ALIMENTACAO = categoria(10, 'Alimentação');
const ACADEMIA = categoria(13, 'Academia', { arquivada: true });
const CATEGORIAS = [SEM_CATEGORIA, categoria(11, 'Salário'), ACADEMIA, ALIMENTACAO];

const resumida = (c: Conta) => ({ id: c.id, nome: c.nome, tipo: c.tipo });

function transacao(dados: Partial<Transacao> = {}): Transacao {
  return {
    id: 7,
    descricao: 'Mercado',
    valor: 1234.5,
    data: '2026-06-14',
    tipo: 'DESPESA',
    categoria: ALIMENTACAO,
    conta: resumida(BANCO),
    contaDestino: null,
    foraDoSaldo: false,
    ...dados,
  };
}

describe('FormularioDeTransacao', () => {
  const rotas: Routes = [
    { path: '', component: TelaVazia },
    { path: 'login', component: TelaVazia },
    { path: 'transacoes', component: TelaVazia },
    {
      path: 'transacoes/nova',
      component: FormularioDeTransacao,
      canDeactivate: [alteracoesNaoSalvasGuard],
    },
    {
      path: 'transacoes/:id/editar',
      component: FormularioDeTransacao,
      canDeactivate: [alteracoesNaoSalvasGuard],
    },
  ];
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    localStorage.clear();
    // "Hoje" = 15/06/2026, ao meio-dia em Brasília.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-15T15:00:00Z'));
    TestBed.configureTestingModule({ providers: providersDeTeste(rotas) });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
    conferirRequisicoes(http);
  });

  /** Abre o formulário e responde as contas e as categorias (com as arquivadas). */
  async function abrir(
    url = '/transacoes/nova',
    contas: Conta[] = CONTAS,
    editada?: Transacao,
  ): Promise<void> {
    await harness.navigateByUrl(url);
    http.expectOne({ method: 'GET', url: '/api/contas' }).flush(contas);
    const categorias = http.expectOne((r) => r.url === '/api/categorias');
    expect(categorias.request.urlWithParams).toBe('/api/categorias?incluirArquivadas=true');
    categorias.flush(CATEGORIAS);
    if (editada) {
      http.expectOne({ method: 'GET', url: `${URL_TRANSACOES}/${editada.id}` }).flush(editada);
    }
    await harness.fixture.whenStable();
  }

  async function editar(editada: Transacao = transacao()): Promise<void> {
    await abrir(`/transacoes/${editada.id}/editar?mes=2026-06&contaId=2`, CONTAS, editada);
  }

  function campo(nome: string): HTMLInputElement {
    return harness.fixture.nativeElement.querySelector(`input[formControlName="${nome}"]`);
  }

  function escolhido(nome: string): string | null {
    return texto(harness.fixture, `mat-select[formControlName="${nome}"] .mat-mdc-select-value`);
  }

  function existeSelecao(nome: string): boolean {
    return (
      harness.fixture.nativeElement.querySelector(`mat-select[formControlName="${nome}"]`) !== null
    );
  }

  function rotulos(): string[] {
    return textos(harness.fixture, 'mat-label');
  }

  async function opcoesDe(nome: string): Promise<string[]> {
    await abrirSelecao(harness.fixture, nome);
    const opcoes = opcoesAbertas().map((o) => (o.textContent ?? '').trim());
    // Fecha escolhendo de novo a opção marcada (ou a primeira).
    const marcada =
      opcoesAbertas().find((o) => o.getAttribute('aria-selected') === 'true') ?? opcoesAbertas()[0];
    await clicar(harness.fixture, marcada);
    return opcoes;
  }

  function tipoMarcado(): string | null {
    const marcado = harness.fixture.nativeElement.querySelector(
      'mat-button-toggle button[aria-checked="true"]',
    ) as HTMLElement | null;
    return marcado?.textContent?.trim() ?? null;
  }

  async function escolherTipo(rotulo: string): Promise<void> {
    await clicar(harness.fixture, botao(rotulo));
  }

  async function salvarEsperando(metodo: string, url: string): Promise<TestRequest> {
    await enviar(harness.fixture);
    return http.expectOne({ method: metodo, url });
  }

  function avisos(): AvisosFalsos {
    return TestBed.inject(AvisosService) as unknown as AvisosFalsos;
  }

  function url(): string {
    return TestBed.inject(Router).url;
  }

  async function preencherDespesa(): Promise<void> {
    preencher(harness.fixture, 'valor', '1.234,5');
    preencher(harness.fixture, 'descricao', '  Mercado  ');
    await escolher(harness.fixture, 'categoriaId', 'Alimentação');
  }

  describe('criar: o lançamento rápido', () => {
    it('começa como despesa, com a data de hoje no fuso local e o foco no valor', async () => {
      vi.setSystemTime(new Date('2026-06-16T01:00:00Z')); // 15/06 às 22h em Brasília
      await abrir();
      expect(texto(harness.fixture, 'h1')).toBe('Nova transação');
      expect(tipoMarcado()).toBe('Despesa');
      expect(campo('data').value).toBe('2026-06-15');
      expect(campo('data').type).toBe('date');
      expect(campo('valor').getAttribute('inputmode')).toBe('decimal');
      await vi.waitFor(() => expect(document.activeElement).toBe(campo('valor')));
    });

    it('envia o corpo da API (valor em texto) e volta para o mês da transação', async () => {
      await abrir('/transacoes/nova?mes=2026-06&contaId=2');
      await preencherDespesa();
      preencher(harness.fixture, 'data', '2026-05-31');

      const pedido = await salvarEsperando('POST', URL_TRANSACOES);
      expect(pedido.request.body).toEqual({
        descricao: 'Mercado',
        valor: '1234.50',
        data: '2026-05-31',
        tipo: 'DESPESA',
        categoriaId: 10,
        contaId: 2,
        contaDestinoId: null,
      });
      pedido.flush(transacao({ data: '2026-05-31' }), { status: 201, statusText: 'Created' });
      await harness.fixture.whenStable();

      // Volta com o filtro de conta de onde veio, mas no mês da transação salva.
      expect(url()).toBe('/transacoes?mes=2026-05&contaId=2');
      expect(avisos().informacoes).toEqual(['Transação salva']);
    });

    it('"Sem categoria" é a opção vazia: vai null (a API põe na "Sem categoria"), sem repetir', async () => {
      await abrir();
      expect(await opcoesDe('categoriaId')).toEqual(['Alimentação', 'Salário', 'Sem categoria']);
      expect(escolhido('categoriaId')).toBe('Sem categoria');
      preencher(harness.fixture, 'valor', '10');
      preencher(harness.fixture, 'descricao', 'Pão');

      const pedido = await salvarEsperando('POST', URL_TRANSACOES);
      expect(pedido.request.body.categoriaId).toBeNull();
      pedido.flush(transacao(), { status: 201, statusText: 'Created' });
      await harness.fixture.whenStable();
    });

    it('categoria arquivada não aparece para escolher', async () => {
      await abrir();
      expect(await opcoesDe('categoriaId')).not.toContain('Academia (arquivada)');
    });

    it('contas em ordem alfabética', async () => {
      await abrir();
      expect(await opcoesDe('contaId')).toEqual(['Banco', 'Carteira', 'Nubank']);
    });

    it('campos vazios: "Campo obrigatório." e nenhum POST', async () => {
      await abrir();
      await enviar(harness.fixture);
      expect(textos(harness.fixture, 'mat-error')).toEqual([
        'Campo obrigatório.',
        'Campo obrigatório.',
      ]);
      http.expectNone({ method: 'POST' });
    });

    it('valor com sinal de menos: mensagem no campo, sem POST', async () => {
      await abrir();
      preencher(harness.fixture, 'valor', '-10');
      preencher(harness.fixture, 'descricao', 'Pão');
      await enviar(harness.fixture);
      expect(texto(harness.fixture, 'mat-error')).toBe('Digite o valor sem o sinal de menos.');
      http.expectNone({ method: 'POST' });
    });

    it('400 com campos: cada mensagem vai para o campo de mesmo nome', async () => {
      await abrir();
      await preencherDespesa();
      (await salvarEsperando('POST', URL_TRANSACOES)).flush(
        corpoDeErro(400, 'Dados inválidos', [
          { campo: 'descricao', mensagem: 'A descrição deve ter no máximo 255 caracteres' },
          { campo: 'data', mensagem: 'A data da transação é obrigatória' },
        ]),
        { status: 400, statusText: 'Bad Request' },
      );
      await harness.fixture.whenStable();
      expect(textos(harness.fixture, 'mat-error')).toEqual([
        'A descrição deve ter no máximo 255 caracteres',
        'A data da transação é obrigatória',
      ]);
      expect(harness.fixture.nativeElement.querySelector('.recado-de-erro')).toBeNull();
    });

    it('toque duplo em Salvar: um POST só, e o botão fica desabilitado', async () => {
      await abrir();
      await preencherDespesa();
      const salvar = botao('Salvar') as HTMLButtonElement;
      // Os dois toques chegam antes de a tela desabilitar o botão.
      salvar.click();
      salvar.click();
      await harness.fixture.whenStable();

      const pedido = http.expectOne({ method: 'POST', url: URL_TRANSACOES });
      expect(salvar.disabled).toBe(true);
      pedido.flush(transacao(), { status: 201, statusText: 'Created' });
      await harness.fixture.whenStable();
    });

    it('Cancelar volta para a lista com os filtros de onde veio', async () => {
      await abrir('/transacoes/nova?mes=2026-04&categoriaId=10');
      expect(botao('Cancelar').getAttribute('href')).toBe('/transacoes?mes=2026-04&categoriaId=10');
    });
  });

  describe('aberto pelo Início (?origem=inicio)', () => {
    it('salvar volta para o Início no mês da transação, com a conta de onde veio', async () => {
      await abrir('/transacoes/nova?origem=inicio&mes=2026-06&contaId=2');
      expect(escolhido('contaId')).toBe('Banco');
      await preencherDespesa();
      preencher(harness.fixture, 'data', '2026-05-31');
      const pedido = await salvarEsperando('POST', URL_TRANSACOES);
      pedido.flush(transacao({ data: '2026-05-31' }), { status: 201, statusText: 'Created' });
      await harness.fixture.whenStable();

      expect(url()).toBe('/?mes=2026-05&contaId=2');
      expect(avisos().informacoes).toEqual(['Transação salva']);
    });

    it('Cancelar volta para o Início só com o mês e a conta (o Início não tem outros filtros)', async () => {
      await abrir(
        '/transacoes/nova?origem=inicio&mes=2026-04&contaId=3&categoriaId=10&ate=2026-04-02',
      );
      expect(botao('Cancelar').getAttribute('href')).toBe('/?mes=2026-04&contaId=3');
    });

    it('excluir e "não existe mais" também voltam para o Início', async () => {
      await abrir('/transacoes/7/editar?origem=inicio&mes=2026-06', CONTAS, transacao());
      await clicar(harness.fixture, botao('Excluir'));
      await esperarDialogo(harness.fixture);
      await clicar(harness.fixture, botao('Excluir', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
      http
        .expectOne({ method: 'DELETE', url: `${URL_TRANSACOES}/7` })
        .flush(null, { status: 204, statusText: 'No Content' });
      await harness.fixture.whenStable();
      expect(url()).toBe('/?mes=2026-06');

      await harness.navigateByUrl('/transacoes/8/editar?origem=inicio&mes=2026-06');
      http.expectOne('/api/contas').flush(CONTAS);
      http.expectOne((r) => r.url === '/api/categorias').flush(CATEGORIAS);
      http
        .expectOne(`${URL_TRANSACOES}/8`)
        .flush(corpoDeErro(404, 'Transação não encontrada com o ID: 8'), {
          status: 404,
          statusText: 'Not Found',
        });
      await harness.fixture.whenStable();
      expect(botao('Voltar para o Início').getAttribute('href')).toBe('/?mes=2026-06');
    });

    it.each(['lista', 'INICIO', 'inicio2', '', 'https://exemplo.com'])(
      'qualquer outro valor de origem ("%s") é ignorado: volta para Transações',
      async (origem) => {
        await abrir(`/transacoes/nova?origem=${encodeURIComponent(origem)}&mes=2026-04&contaId=2`);
        expect(botao('Cancelar').getAttribute('href')).toBe('/transacoes?mes=2026-04&contaId=2');

        await preencherDespesa();
        const pedido = await salvarEsperando('POST', URL_TRANSACOES);
        pedido.flush(transacao(), { status: 201, statusText: 'Created' });
        await harness.fixture.whenStable();
        expect(url()).toBe('/transacoes?mes=2026-06&contaId=2');
      },
    );
  });

  describe('conta padrão', () => {
    async function salvarDespesaNa(conta: string | null): Promise<TestRequest> {
      if (conta) {
        await escolher(harness.fixture, 'contaId', conta);
      }
      preencher(harness.fixture, 'valor', '10');
      preencher(harness.fixture, 'descricao', 'Pão');
      return salvarEsperando('POST', URL_TRANSACOES);
    }

    it('sem nada lembrado: a primeira em ordem alfabética', async () => {
      await abrir();
      expect(escolhido('contaId')).toBe('Banco');
    });

    it('lembra a conta do último lançamento (só o id, no localStorage)', async () => {
      localStorage.setItem(CHAVE_CONTA_PADRAO, '3');
      await abrir();
      expect(escolhido('contaId')).toBe('Nubank');

      const pedido = await salvarDespesaNa('Carteira');
      pedido.flush(transacao({ conta: resumida(CARTEIRA) }), {
        status: 201,
        statusText: 'Created',
      });
      await harness.fixture.whenStable();
      expect(localStorage.getItem(CHAVE_CONTA_PADRAO)).toBe('1');
      expect(localStorage.length).toBe(1);
    });

    it('a conta do filtro da lista vale mais que a lembrada', async () => {
      localStorage.setItem(CHAVE_CONTA_PADRAO, '3');
      await abrir('/transacoes/nova?mes=2026-06&contaId=1');
      expect(escolhido('contaId')).toBe('Carteira');
    });

    it('conta lembrada que não existe mais: a primeira', async () => {
      localStorage.setItem(CHAVE_CONTA_PADRAO, '99');
      await abrir();
      expect(escolhido('contaId')).toBe('Banco');
    });

    it('POST recusado: não lembra', async () => {
      await abrir();
      const pedido = await salvarDespesaNa('Nubank');
      pedido.flush(corpoDeErro(400, 'Dados inválidos'), { status: 400, statusText: 'Bad Request' });
      await harness.fixture.whenStable();
      expect(localStorage.getItem(CHAVE_CONTA_PADRAO)).toBeNull();
    });

    it('transferência não muda a conta lembrada (ela é a do gasto do dia a dia)', async () => {
      localStorage.setItem(CHAVE_CONTA_PADRAO, '1');
      await abrir();
      await escolherTipo('Transferência');
      await escolher(harness.fixture, 'contaId', 'Banco');
      await escolher(harness.fixture, 'contaDestinoId', 'Nubank');
      preencher(harness.fixture, 'valor', '300');
      preencher(harness.fixture, 'descricao', 'Fatura');
      (await salvarEsperando('POST', URL_TRANSACOES)).flush(
        transacao({ tipo: 'TRANSFERENCIA', categoria: null, contaDestino: resumida(NUBANK) }),
        { status: 201, statusText: 'Created' },
      );
      await harness.fixture.whenStable();
      expect(localStorage.getItem(CHAVE_CONTA_PADRAO)).toBe('1');
    });

    it('localStorage bloqueado: o formulário funciona sem lembrar', async () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new DOMException('bloqueado', 'SecurityError');
      });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('bloqueado', 'SecurityError');
      });
      await abrir();
      expect(escolhido('contaId')).toBe('Banco');
      const pedido = await salvarDespesaNa(null);
      pedido.flush(transacao(), { status: 201, statusText: 'Created' });
      await harness.fixture.whenStable();
      expect(url()).toBe('/transacoes?mes=2026-06');
    });
  });

  describe('transferência', () => {
    it('a categoria some; aparecem "De" e "Para"; "Para" não oferece a conta de origem', async () => {
      await abrir();
      expect(rotulos()).toEqual(['Valor', 'Descrição', 'Categoria', 'Conta', 'Data']);
      await escolherTipo('Transferência');
      expect(rotulos()).toEqual(['Valor', 'Descrição', 'De', 'Para', 'Data']);
      expect(existeSelecao('categoriaId')).toBe(false);
      expect(await opcoesDe('contaDestinoId')).toEqual(['Carteira', 'Nubank']);
    });

    it('envia sem categoria, mesmo se uma foi escolhida antes de trocar o tipo', async () => {
      await abrir();
      await preencherDespesa(); // escolheu Alimentação como despesa
      await escolherTipo('Transferência');
      await escolher(harness.fixture, 'contaDestinoId', 'Nubank');

      const pedido = await salvarEsperando('POST', URL_TRANSACOES);
      expect(pedido.request.body).toEqual({
        descricao: 'Mercado',
        valor: '1234.50',
        data: '2026-06-15',
        tipo: 'TRANSFERENCIA',
        categoriaId: null,
        contaId: 2,
        contaDestinoId: 3,
      });
      pedido.flush(transacao(), { status: 201, statusText: 'Created' });
      await harness.fixture.whenStable();
    });

    it('voltar para receita: o destino escolhido não vai junto', async () => {
      await abrir();
      await escolherTipo('Transferência');
      await escolher(harness.fixture, 'contaDestinoId', 'Nubank');
      await escolherTipo('Receita');
      expect(existeSelecao('contaDestinoId')).toBe(false);
      preencher(harness.fixture, 'valor', '5000');
      preencher(harness.fixture, 'descricao', 'Salário');

      const pedido = await salvarEsperando('POST', URL_TRANSACOES);
      expect(pedido.request.body.tipo).toBe('RECEITA');
      expect(pedido.request.body.contaDestinoId).toBeNull();
      pedido.flush(transacao(), { status: 201, statusText: 'Created' });
      await harness.fixture.whenStable();
    });

    it('destino é obrigatório na transferência', async () => {
      await abrir();
      await escolherTipo('Transferência');
      preencher(harness.fixture, 'valor', '10');
      preencher(harness.fixture, 'descricao', 'x');
      await enviar(harness.fixture);
      expect(textos(harness.fixture, 'mat-error')).toEqual(['Campo obrigatório.']);
      http.expectNone({ method: 'POST' });
    });

    it('escolher em "De" a conta que estava em "Para" limpa o "Para"', async () => {
      await abrir();
      await escolherTipo('Transferência');
      await escolher(harness.fixture, 'contaDestinoId', 'Nubank');
      await escolher(harness.fixture, 'contaId', 'Nubank');
      expect(escolhido('contaDestinoId')).toBe('');
      expect(await opcoesDe('contaDestinoId')).toEqual(['Banco', 'Carteira']);
    });

    it('com uma conta só, a transferência fica desabilitada e explicada', async () => {
      await abrir('/transacoes/nova', [CARTEIRA]);
      expect((botao('Transferência') as HTMLButtonElement).disabled).toBe(true);
      expect(texto(harness.fixture, '.dica-do-tipo')).toBe('Transferência precisa de duas contas.');
    });
  });

  describe('aviso de fora do saldo, antes de salvar', () => {
    it('data anterior ao saldo inicial da conta: avisa; no próprio dia, não', async () => {
      await abrir('/transacoes/nova?contaId=1'); // Carteira, saldo inicial em 10/06
      expect(textos(harness.fixture, '.aviso-da-data')).toEqual([]);

      preencher(harness.fixture, 'data', '2026-06-09');
      await harness.fixture.whenStable();
      expect(textos(harness.fixture, '.aviso-da-data')).toEqual([
        '⚠ Antes do saldo inicial de Carteira (10/06/2026): esta transação não vai entrar no saldo dela.',
      ]);

      preencher(harness.fixture, 'data', '2026-06-10');
      await harness.fixture.whenStable();
      expect(textos(harness.fixture, '.aviso-da-data')).toEqual([]);
    });

    it('não bloqueia: dá para salvar assim mesmo', async () => {
      await abrir('/transacoes/nova?contaId=1');
      preencher(harness.fixture, 'data', '2026-06-01');
      preencher(harness.fixture, 'valor', '10');
      preencher(harness.fixture, 'descricao', 'Pão de ontem');
      (await salvarEsperando('POST', URL_TRANSACOES)).flush(transacao(), {
        status: 201,
        statusText: 'Created',
      });
      await harness.fixture.whenStable();
    });

    it('na transferência, olha as duas contas', async () => {
      await abrir();
      await escolherTipo('Transferência');
      await escolher(harness.fixture, 'contaId', 'Banco');
      await escolher(harness.fixture, 'contaDestinoId', 'Nubank'); // saldo inicial em 12/06
      preencher(harness.fixture, 'data', '2026-06-11');
      await harness.fixture.whenStable();
      expect(textos(harness.fixture, '.aviso-da-data')).toEqual([
        '⚠ Antes do saldo inicial de Nubank (12/06/2026): esta transação não vai entrar no saldo dela.',
      ]);

      // Como despesa, o destino escondido não conta.
      await escolherTipo('Despesa');
      expect(textos(harness.fixture, '.aviso-da-data')).toEqual([]);
    });
  });

  describe('editar', () => {
    it('carrega os campos e salva com PUT, voltando para a lista de onde veio', async () => {
      await editar();
      expect(texto(harness.fixture, 'h1')).toBe('Editar transação');
      expect(campo('valor').value).toBe('1.234,50');
      expect(campo('descricao').value).toBe('Mercado');
      expect(escolhido('categoriaId')).toBe('Alimentação');
      expect(escolhido('contaId')).toBe('Banco');
      expect(campo('data').value).toBe('2026-06-14');
      // Ao editar, o foco não pula para o valor.
      expect(document.activeElement).not.toBe(campo('valor'));

      preencher(harness.fixture, 'valor', '99,9');
      const pedido = await salvarEsperando('PUT', `${URL_TRANSACOES}/7`);
      expect(pedido.request.body).toEqual({
        descricao: 'Mercado',
        valor: '99.90',
        data: '2026-06-14',
        tipo: 'DESPESA',
        categoriaId: 10,
        contaId: 2,
        contaDestinoId: null,
      });
      pedido.flush(transacao({ valor: 99.9 }));
      await harness.fixture.whenStable();
      expect(url()).toBe('/transacoes?mes=2026-06&contaId=2');
    });

    it('categoria arquivada: abre com ela marcada e o PUT a mantém', async () => {
      await editar(transacao({ categoria: ACADEMIA }));
      expect(escolhido('categoriaId')).toBe('Academia (arquivada)');
      expect(await opcoesDe('categoriaId')).toEqual([
        'Academia (arquivada)',
        'Alimentação',
        'Salário',
        'Sem categoria',
      ]);

      preencher(harness.fixture, 'valor', '80');
      const pedido = await salvarEsperando('PUT', `${URL_TRANSACOES}/7`);
      expect(pedido.request.body.categoriaId).toBe(13);
      pedido.flush(transacao({ categoria: ACADEMIA }));
      await harness.fixture.whenStable();
    });

    it('transação na "Sem categoria": aparece como a opção vazia', async () => {
      await editar(transacao({ categoria: SEM_CATEGORIA }));
      expect(escolhido('categoriaId')).toBe('Sem categoria');
    });

    it('transferência: abre com De e Para', async () => {
      await editar(
        transacao({ tipo: 'TRANSFERENCIA', categoria: null, contaDestino: resumida(NUBANK) }),
      );
      expect(tipoMarcado()).toBe('Transferência');
      expect(escolhido('contaId')).toBe('Banco');
      expect(escolhido('contaDestinoId')).toBe('Nubank');
    });

    it('trocar o tipo ao editar: despesa vira transferência no PUT', async () => {
      await editar();
      await escolherTipo('Transferência');
      await escolher(harness.fixture, 'contaDestinoId', 'Carteira');
      const pedido = await salvarEsperando('PUT', `${URL_TRANSACOES}/7`);
      expect(pedido.request.body).toMatchObject({
        tipo: 'TRANSFERENCIA',
        categoriaId: null,
        contaId: 2,
        contaDestinoId: 1,
      });
      pedido.flush(transacao());
      await harness.fixture.whenStable();
    });

    it('transação fora do saldo: aviso no topo', async () => {
      await editar(transacao({ foraDoSaldo: true }));
      expect(textos(harness.fixture, '.recado.aviso-fora-do-saldo')).toEqual([
        '⚠ Esta transação está fora do saldo: a data é anterior ao saldo inicial da conta.',
      ]);
    });

    it('404 ao abrir: "não existe mais", com o caminho de volta', async () => {
      await harness.navigateByUrl('/transacoes/7/editar?mes=2026-06');
      http.expectOne('/api/contas').flush(CONTAS);
      http.expectOne((r) => r.url === '/api/categorias').flush(CATEGORIAS);
      http
        .expectOne(`${URL_TRANSACOES}/7`)
        .flush(corpoDeErro(404, 'Transação não encontrada com o ID: 7'), {
          status: 404,
          statusText: 'Not Found',
        });
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '[role="alert"] p')).toBe(
        'Esta transação não existe mais (pode ter sido excluída em outra aba).',
      );
      expect(botao('Voltar para Transações').getAttribute('href')).toBe('/transacoes?mes=2026-06');
    });

    it('id que não é número: "não existe mais", sem chamar a API', async () => {
      await harness.navigateByUrl('/transacoes/abc/editar');
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '[role="alert"] p')).toContain('não existe mais');
    });

    it('falha ao carregar: "Tentar de novo"', async () => {
      await harness.navigateByUrl('/transacoes/7/editar');
      const contas = http.expectOne('/api/contas');
      const categorias = http.expectOne((r) => r.url === '/api/categorias');
      const editada = http.expectOne(`${URL_TRANSACOES}/7`);
      contas.error(new ProgressEvent('error'));
      // As três vão juntas (forkJoin): a falha de uma cancela as outras.
      expect(categorias.cancelled && editada.cancelled).toBe(true);
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '[role="alert"] p')).toBe(
        'Não foi possível carregar o formulário.',
      );
      await clicar(harness.fixture, botao('Tentar de novo'));
      http.expectOne('/api/contas').flush(CONTAS);
      http.expectOne((r) => r.url === '/api/categorias').flush(CATEGORIAS);
      http.expectOne(`${URL_TRANSACOES}/7`).flush(transacao());
      await harness.fixture.whenStable();
      expect(campo('descricao').value).toBe('Mercado');
    });

    it('404 ao salvar (conta excluída em outra aba): mensagem no topo e a conta sai das opções', async () => {
      await editar();
      (await salvarEsperando('PUT', `${URL_TRANSACOES}/7`)).flush(
        corpoDeErro(404, 'Conta não encontrada com o ID: 2'),
        { status: 404, statusText: 'Not Found' },
      );
      http.expectOne('/api/contas').flush([NUBANK, CARTEIRA]);
      http.expectOne((r) => r.url === '/api/categorias').flush(CATEGORIAS);
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '.recado-de-erro')).toBe('Conta não encontrada com o ID: 2');
      expect(escolhido('contaId')).toBe('');
      expect(texto(harness.fixture, 'mat-error')).toBe('Campo obrigatório.');
    });

    it('409 (categoria arquivada em outra aba): mensagem e a categoria sai das opções', async () => {
      await editar(transacao({ categoria: SEM_CATEGORIA }));
      await escolher(harness.fixture, 'categoriaId', 'Alimentação');
      (await salvarEsperando('PUT', `${URL_TRANSACOES}/7`)).flush(
        corpoDeErro(409, 'A categoria está arquivada.'),
        { status: 409, statusText: 'Conflict' },
      );
      http.expectOne('/api/contas').flush(CONTAS);
      http
        .expectOne((r) => r.url === '/api/categorias')
        .flush([SEM_CATEGORIA, { ...ALIMENTACAO, arquivada: true }]);
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '.recado-de-erro')).toBe('A categoria está arquivada.');
      expect(escolhido('categoriaId')).toBe('Sem categoria');
    });
  });

  describe('excluir', () => {
    async function pedirParaExcluir(): Promise<void> {
      await clicar(harness.fixture, botao('Excluir'));
      expect((await esperarDialogo(harness.fixture)).textContent).toContain('Excluir "Mercado"?');
    }

    it('só aparece ao editar', async () => {
      await abrir();
      expect(() => botao('Excluir')).toThrow();
    });

    it('confirma, exclui e volta para a lista com o aviso', async () => {
      await editar();
      await pedirParaExcluir();
      await clicar(harness.fixture, botao('Excluir', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
      http
        .expectOne({ method: 'DELETE', url: `${URL_TRANSACOES}/7` })
        .flush(null, { status: 204, statusText: 'No Content' });
      await harness.fixture.whenStable();
      expect(url()).toBe('/transacoes?mes=2026-06&contaId=2');
      expect(avisos().informacoes).toEqual(['Transação excluída']);
    });

    it('cancelar não chama a API, e o Excluir volta a funcionar', async () => {
      await editar();
      await pedirParaExcluir();
      await clicar(harness.fixture, botao('Cancelar', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
      http.expectNone({ method: 'DELETE' });
      expect((botao('Excluir') as HTMLButtonElement).disabled).toBe(false);
    });

    it('toque duplo: um diálogo só, um DELETE só; Salvar e Excluir desabilitados', async () => {
      await editar();
      const excluir = botao('Excluir') as HTMLButtonElement;
      excluir.click();
      excluir.click();
      await esperarDialogo(harness.fixture);
      expect(document.querySelectorAll('mat-dialog-container')).toHaveLength(1);
      await clicar(harness.fixture, botao('Excluir', dialogo()!));
      await esperarDialogoFechar(harness.fixture);

      const pedido = http.expectOne({ method: 'DELETE', url: `${URL_TRANSACOES}/7` });
      expect(excluir.disabled).toBe(true);
      expect((botao('Salvar') as HTMLButtonElement).disabled).toBe(true);
      pedido.flush(null, { status: 204, statusText: 'No Content' });
      await harness.fixture.whenStable();
    });

    it('404 (já excluída em outra aba): avisa e volta para a lista', async () => {
      await editar();
      await pedirParaExcluir();
      await clicar(harness.fixture, botao('Excluir', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
      http
        .expectOne({ method: 'DELETE', url: `${URL_TRANSACOES}/7` })
        .flush(corpoDeErro(404, 'Transação não encontrada com o ID: 7'), {
          status: 404,
          statusText: 'Not Found',
        });
      await harness.fixture.whenStable();
      expect(avisos().informacoes).toEqual(['Esta transação já tinha sido excluída.']);
      expect(url()).toBe('/transacoes?mes=2026-06&contaId=2');
    });
  });

  describe('alterações não salvas', () => {
    beforeEach(() => {
      // O aviso só vale com a sessão aberta (ver alteracoesNaoSalvasGuard).
      logar(TestBed.inject(AutenticacaoService), http);
    });

    it('sair com algo digitado pergunta; "Continuar editando" fica, "Descartar" sai', async () => {
      await abrir();
      preencher(harness.fixture, 'valor', '10');

      // Sem esperar a tela ficar estável: a navegação fica parada no diálogo até a resposta.
      botao('Cancelar').click();
      await vi.waitFor(() => expect(dialogo()?.textContent).toContain('Descartar as alterações?'));
      botao('Continuar editando', dialogo()!).click();
      await esperarDialogoFechar(harness.fixture);
      expect(url()).toBe('/transacoes/nova');
      expect(campo('valor').value).toBe('10,00');

      botao('Cancelar').click();
      await vi.waitFor(() => expect(dialogo()?.textContent).toContain('Descartar'));
      botao('Descartar', dialogo()!).click();
      await esperarDialogoFechar(harness.fixture);
      expect(url()).toBe('/transacoes');
    });

    it('sem nada digitado (inclusive ao só abrir uma para editar), sai sem perguntar', async () => {
      await editar();
      await clicar(harness.fixture, botao('Cancelar'));
      expect(dialogo()).toBeNull();
      expect(url()).toBe('/transacoes?mes=2026-06&contaId=2');
    });

    it('depois de salvar, volta sem perguntar', async () => {
      await abrir();
      await preencherDespesa();
      (await salvarEsperando('POST', URL_TRANSACOES)).flush(transacao(), {
        status: 201,
        statusText: 'Created',
      });
      await harness.fixture.whenStable();
      expect(dialogo()).toBeNull();
      expect(url()).toBe('/transacoes?mes=2026-06');
    });

    it('depois de excluir, volta sem perguntar', async () => {
      await editar();
      preencher(harness.fixture, 'valor', '1');
      await clicar(harness.fixture, botao('Excluir'));
      await esperarDialogo(harness.fixture);
      await clicar(harness.fixture, botao('Excluir', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
      http
        .expectOne({ method: 'DELETE', url: `${URL_TRANSACOES}/7` })
        .flush(null, { status: 204, statusText: 'No Content' });
      await harness.fixture.whenStable();
      expect(dialogo()).toBeNull();
      expect(url()).toBe('/transacoes?mes=2026-06&contaId=2');
    });

    it('sessão expirada com algo digitado: vai ao login sem perguntar', async () => {
      await abrir();
      preencher(harness.fixture, 'valor', '10');
      TestBed.inject(AutenticacaoService).sessaoExpirada();
      await harness.fixture.whenStable();
      expect(dialogo()).toBeNull();
      expect(url()).toMatch(/^\/login/);
    });

    it('fechar a aba ou recarregar com algo digitado: o navegador avisa', async () => {
      await abrir();
      const intocado = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(intocado);
      expect(intocado.defaultPrevented).toBe(false);

      preencher(harness.fixture, 'valor', '10');
      const alterado = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(alterado);
      expect(alterado.defaultPrevented).toBe(true);
    });
  });
});
