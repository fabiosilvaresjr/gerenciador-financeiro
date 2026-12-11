import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  AvisosFalsos,
  conferirRequisicoes,
  corpoDeErro,
  providersDeTeste,
  TelaVazia,
} from '../../../testes/apoio';
import {
  botao,
  clicar,
  dialogo,
  esperarDialogo,
  esperarDialogoFechar,
  texto,
  textos,
} from '../../../testes/telas';
import { AvisosService } from '../../core/erros/avisos.service';
import { Conta } from '../../dados/contas';
import { EXPLICACAO_CONTA_COM_TRANSACOES, ListaDeContas } from './lista-de-contas';

const URL_CONTAS = '/api/contas';

function conta(dados: Partial<Conta>): Conta {
  return {
    id: 1,
    nome: 'Carteira',
    tipo: 'CARTEIRA',
    saldoInicial: 0,
    dataSaldoInicial: '2026-06-01',
    saldoAtual: 0,
    transacoesForaDoSaldo: 0,
    ...dados,
  };
}

describe('ListaDeContas', () => {
  const rotas: Routes = [
    { path: 'contas', component: ListaDeContas },
    { path: 'contas/nova', component: TelaVazia },
    { path: 'contas/:id/editar', component: TelaVazia },
  ];
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: providersDeTeste(rotas) });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/contas', ListaDeContas);
  });

  afterEach(() => conferirRequisicoes(http));

  async function responderLista(contas: Conta[]): Promise<void> {
    http.expectOne({ method: 'GET', url: URL_CONTAS }).flush(contas);
    await harness.fixture.whenStable();
  }

  function avisos(): AvisosFalsos {
    return TestBed.inject(AvisosService) as unknown as AvisosFalsos;
  }

  it('mostra as contas em ordem alfabética do português (a API não ordena)', async () => {
    await responderLista([
      conta({ id: 1, nome: 'Nubank' }),
      conta({ id: 2, nome: 'banco do brasil' }),
      conta({ id: 3, nome: 'Água Viva Investimentos' }),
    ]);
    expect(textos(harness.fixture, '.nome-da-conta')).toEqual([
      'Água Viva Investimentos',
      'banco do brasil',
      'Nubank',
    ]);
  });

  it('mostra o tipo em português e o saldo atual em reais, como veio da API', async () => {
    await responderLista([conta({ tipo: 'POUPANCA', saldoInicial: 100, saldoAtual: 1234.5 })]);
    expect(texto(harness.fixture, '.tipo-da-conta')).toBe('Poupança');
    // O Intl põe um espaço não separável entre "R$" e o número.
    expect(texto(harness.fixture, '.saldo-atual')).toBe('R$ 1.234,50');
    expect(texto(harness.fixture, '.saldo-inicial')).toBe(
      'Saldo inicial de R$ 100,00 em 01/06/2026',
    );
    expect(harness.fixture.nativeElement.querySelector('.saldo-negativo')).toBeNull();
  });

  it('saldo negativo em destaque; no cartão, a legenda "fatura em aberto"', async () => {
    await responderLista([
      conta({ id: 1, nome: 'Conta', tipo: 'CORRENTE', saldoAtual: -50 }),
      conta({ id: 2, nome: 'Nubank', tipo: 'CARTAO_CREDITO', saldoAtual: -1500 }),
    ]);
    const negativos = textos(harness.fixture, '.saldo-negativo');
    expect(negativos).toEqual(['-R$ 50,00', '-R$ 1.500,00']);
    expect(textos(harness.fixture, '.legenda-do-saldo')).toEqual(['fatura em aberto']);
  });

  it('cartão com saldo positivo (crédito) não tem a legenda nem o destaque', async () => {
    await responderLista([conta({ tipo: 'CARTAO_CREDITO', saldoAtual: 20 })]);
    expect(texto(harness.fixture, '.legenda-do-saldo')).toBeNull();
    expect(harness.fixture.nativeElement.querySelector('.saldo-negativo')).toBeNull();
  });

  it('aviso de transações fora do saldo, no singular e no plural; nenhum com 0', async () => {
    await responderLista([
      conta({ id: 1, nome: 'A', transacoesForaDoSaldo: 1 }),
      conta({ id: 2, nome: 'B', transacoesForaDoSaldo: 3 }),
      conta({ id: 3, nome: 'C', transacoesForaDoSaldo: 0 }),
    ]);
    expect(textos(harness.fixture, '.aviso-fora-do-saldo')).toEqual([
      '⚠ 1 transação antes de 01/06/2026 não entra no saldo. Corrija a data dela ou a data do saldo inicial. Ver a transação',
      '⚠ 3 transações antes de 01/06/2026 não entram no saldo. Corrija a data delas ou a data do saldo inicial. Ver as transações',
    ]);
  });

  it('"Ver as transações" abre a lista da conta até o dia ANTERIOR ao saldo inicial', async () => {
    // Exatamente as que a API contou: as da conta (origem ou destino) com data anterior ao saldo
    // inicial. Na virada do mês (e no ano bissexto), o dia anterior é o último do mês de antes.
    await responderLista([
      conta({ id: 4, nome: 'A', dataSaldoInicial: '2026-06-15', transacoesForaDoSaldo: 2 }),
      conta({ id: 5, nome: 'B', dataSaldoInicial: '2026-03-01', transacoesForaDoSaldo: 1 }),
      conta({ id: 6, nome: 'C', dataSaldoInicial: '2024-03-01', transacoesForaDoSaldo: 1 }),
    ]);
    const links = Array.from(
      harness.fixture.nativeElement.querySelectorAll('.ver-transacoes'),
    ) as HTMLAnchorElement[];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/transacoes?contaId=4&ate=2026-06-14',
      '/transacoes?contaId=5&ate=2026-02-28',
      '/transacoes?contaId=6&ate=2024-02-29',
    ]);
  });

  it('lista vazia: convida a criar a primeira conta', async () => {
    await responderLista([]);
    expect(texto(harness.fixture, '.estado-da-lista p')).toBe('Nenhuma conta ainda.');
    expect(botao('Criar a primeira conta').getAttribute('href')).toBe('/contas/nova');
  });

  it('os links levam ao formulário de criar e de editar', async () => {
    await responderLista([conta({ id: 7 })]);
    expect(botao('Nova conta').getAttribute('href')).toBe('/contas/nova');
    expect(botao('Editar').getAttribute('href')).toBe('/contas/7/editar');
  });

  it('falha ao carregar: mostra "Tentar de novo", que carrega de novo', async () => {
    http
      .expectOne(URL_CONTAS)
      .flush(corpoDeErro(500, 'x'), { status: 500, statusText: 'Server Error' });
    await harness.fixture.whenStable();
    expect(texto(harness.fixture, '[role="alert"] p')).toBe('Não foi possível carregar as contas.');

    await clicar(harness.fixture, botao('Tentar de novo'));
    await responderLista([conta({ nome: 'Carteira' })]);
    expect(textos(harness.fixture, '.nome-da-conta')).toEqual(['Carteira']);
  });

  describe('excluir', () => {
    beforeEach(async () => {
      await responderLista([conta({ id: 1, nome: 'Carteira' }), conta({ id: 2, nome: 'Nubank' })]);
    });

    async function pedirParaExcluirANubank(): Promise<void> {
      const cartao = harness.fixture.nativeElement.querySelectorAll('.cartao-de-conta')[1];
      await clicar(harness.fixture, botao('Excluir', cartao));
      expect(dialogo()?.textContent).toContain('Excluir a conta "Nubank"?');
    }

    it('toque duplo em Excluir: um diálogo só e um DELETE só; o botão fica desabilitado', async () => {
      const cartao = harness.fixture.nativeElement.querySelectorAll('.cartao-de-conta')[1];
      const excluir = botao('Excluir', cartao) as HTMLButtonElement;
      // Os dois toques chegam antes de a tela se atualizar.
      excluir.click();
      excluir.click();
      await esperarDialogo(harness.fixture);
      expect(document.querySelectorAll('mat-dialog-container')).toHaveLength(1);

      await clicar(harness.fixture, botao('Excluir', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
      const pedido = http.expectOne({ method: 'DELETE', url: `${URL_CONTAS}/2` });
      expect(excluir.disabled).toBe(true);
      excluir.click();
      await harness.fixture.whenStable();
      http.expectNone({ method: 'DELETE' });

      pedido.flush(null, { status: 204, statusText: 'No Content' });
      await harness.fixture.whenStable();
      expect(textos(harness.fixture, '.nome-da-conta')).toEqual(['Carteira']);
    });

    it('depois de cancelar, o Excluir volta a funcionar', async () => {
      await pedirParaExcluirANubank();
      await clicar(harness.fixture, botao('Cancelar', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
      await pedirParaExcluirANubank();
      await clicar(harness.fixture, botao('Cancelar', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
    });

    it('pede confirmação; cancelar não chama a API', async () => {
      await pedirParaExcluirANubank();
      await clicar(harness.fixture, botao('Cancelar', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
      http.expectNone({ method: 'DELETE' });
    });

    it('204: some da lista, com o aviso', async () => {
      await pedirParaExcluirANubank();
      await clicar(harness.fixture, botao('Excluir', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
      http.expectOne({ method: 'DELETE', url: `${URL_CONTAS}/2` }).flush(null, {
        status: 204,
        statusText: 'No Content',
      });
      await harness.fixture.whenStable();

      expect(textos(harness.fixture, '.nome-da-conta')).toEqual(['Carteira']);
      expect(avisos().informacoes).toEqual(['Conta excluída']);
    });

    it('409 (conta com transações): explica o que fazer, e a conta continua na lista', async () => {
      await pedirParaExcluirANubank();
      await clicar(harness.fixture, botao('Excluir', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
      http
        .expectOne({ method: 'DELETE', url: `${URL_CONTAS}/2` })
        .flush(corpoDeErro(409, 'A conta possui transações e não pode ser excluída.'), {
          status: 409,
          statusText: 'Conflict',
        });
      const conteudo = (await esperarDialogo(harness.fixture)).textContent ?? '';
      expect(conteudo).toContain('A conta possui transações e não pode ser excluída.');
      expect(conteudo).toContain(EXPLICACAO_CONTA_COM_TRANSACOES);
      await clicar(harness.fixture, botao('Entendi', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
      expect(textos(harness.fixture, '.nome-da-conta')).toEqual(['Carteira', 'Nubank']);
    });

    it('404 (já excluída em outra aba): avisa e recarrega a lista', async () => {
      await pedirParaExcluirANubank();
      await clicar(harness.fixture, botao('Excluir', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
      http
        .expectOne({ method: 'DELETE', url: `${URL_CONTAS}/2` })
        .flush(corpoDeErro(404, 'Conta não encontrada com o ID: 2'), {
          status: 404,
          statusText: 'Not Found',
        });
      await harness.fixture.whenStable();

      expect(avisos().informacoes).toEqual(['Esta conta já não existia.']);
      await responderLista([conta({ id: 1, nome: 'Carteira' })]);
      expect(textos(harness.fixture, '.nome-da-conta')).toEqual(['Carteira']);
    });
  });
});
