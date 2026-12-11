import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  AvisosFalsos,
  conferirRequisicoes,
  logar,
  corpoDeErro,
  providersDeTeste,
  TelaVazia,
} from '../../../testes/apoio';
import {
  abrirSelecao,
  botao,
  clicar,
  dialogo,
  enviar,
  esperarDialogoFechar,
  escolher,
  opcoesAbertas,
  preencher,
  texto,
} from '../../../testes/telas';
import { alteracoesNaoSalvasGuard } from '../../compartilhado/alteracoes-nao-salvas.guard';
import { AutenticacaoService } from '../../core/autenticacao/autenticacao.service';
import { AvisosService } from '../../core/erros/avisos.service';
import { Conta } from '../../dados/contas';
import { FormularioDeConta } from './formulario-de-conta';

const URL_CONTAS = '/api/contas';

const NUBANK: Conta = {
  id: 5,
  nome: 'Nubank',
  tipo: 'CARTAO_CREDITO',
  saldoInicial: -1500,
  dataSaldoInicial: '2026-06-01',
  saldoAtual: -1500,
  transacoesForaDoSaldo: 0,
};

describe('FormularioDeConta', () => {
  const rotas: Routes = [
    { path: 'login', component: TelaVazia },
    { path: 'contas', component: TelaVazia },
    {
      path: 'contas/nova',
      component: FormularioDeConta,
      canDeactivate: [alteracoesNaoSalvasGuard],
    },
    {
      path: 'contas/:id/editar',
      component: FormularioDeConta,
      canDeactivate: [alteracoesNaoSalvasGuard],
    },
  ];
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: providersDeTeste(rotas) });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    vi.useRealTimers();
    conferirRequisicoes(http);
  });

  async function abrir(url: string): Promise<void> {
    await harness.navigateByUrl(url);
    await harness.fixture.whenStable();
  }

  async function editarONubank(conta: Conta = NUBANK): Promise<void> {
    await abrir('/contas/5/editar');
    http.expectOne({ method: 'GET', url: `${URL_CONTAS}/5` }).flush(conta);
    await harness.fixture.whenStable();
  }

  function campo(nome: string): HTMLInputElement {
    return harness.fixture.nativeElement.querySelector(`input[formControlName="${nome}"]`);
  }

  function rotuloDoSaldo(): string | null {
    return texto(harness.fixture, '.campo-do-saldo mat-label');
  }

  function devoMarcado(): boolean {
    // Seletor de escolha única: o Material usa role="radio" e aria-checked no botão.
    return botao('Devo').getAttribute('aria-checked') === 'true';
  }

  function avisos(): AvisosFalsos {
    return TestBed.inject(AvisosService) as unknown as AvisosFalsos;
  }

  async function salvarEsperando(metodo: string, url: string) {
    await enviar(harness.fixture);
    return http.expectOne({ method: metodo, url });
  }

  describe('criar', () => {
    it('a data do saldo inicial começa com hoje, montada no fuso local (22h em Brasília)', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-06-16T01:00:00Z')); // 15/06 às 22h em Brasília
      await abrir('/contas/nova');
      expect(campo('dataSaldoInicial').value).toBe('2026-06-15');
      expect(campo('dataSaldoInicial').type).toBe('date');
    });

    it('envia o corpo da API, com o saldo como texto; depois volta para a lista', async () => {
      await abrir('/contas/nova');
      expect(texto(harness.fixture, 'h1')).toBe('Nova conta');
      preencher(harness.fixture, 'nome', 'Banco do Brasil');
      preencher(harness.fixture, 'saldoInicial', '1.234,5');
      preencher(harness.fixture, 'dataSaldoInicial', '2026-06-01');

      const requisicao = await salvarEsperando('POST', URL_CONTAS);
      expect(requisicao.request.body).toEqual({
        nome: 'Banco do Brasil',
        tipo: 'CORRENTE',
        saldoInicial: '1234.50',
        dataSaldoInicial: '2026-06-01',
      });
      requisicao.flush({ ...NUBANK, id: 9 }, { status: 201, statusText: 'Created' });
      await harness.fixture.whenStable();

      expect(TestBed.inject(Router).url).toBe('/contas');
      expect(avisos().informacoes).toEqual(['Conta salva']);
    });

    it('"Devo" manda o valor negativo, com o sinal posto por texto', async () => {
      await abrir('/contas/nova');
      preencher(harness.fixture, 'nome', 'Conta');
      preencher(harness.fixture, 'saldoInicial', '50');
      await clicar(harness.fixture, botao('Devo'));

      const requisicao = await salvarEsperando('POST', URL_CONTAS);
      expect(requisicao.request.body.saldoInicial).toBe('-50.00');
      requisicao.flush(NUBANK);
    });

    it('"Devo" com zero manda "0.00", nunca "-0.00"', async () => {
      await abrir('/contas/nova');
      preencher(harness.fixture, 'nome', 'Conta');
      preencher(harness.fixture, 'saldoInicial', '0,00');
      await clicar(harness.fixture, botao('Devo'));

      const requisicao = await salvarEsperando('POST', URL_CONTAS);
      expect(requisicao.request.body.saldoInicial).toBe('0.00');
      requisicao.flush(NUBANK);
    });

    it('a lista de tipos tem os 5, inclusive o cartão de crédito', async () => {
      await abrir('/contas/nova');
      await abrirSelecao(harness.fixture, 'tipo');
      expect(opcoesAbertas().map((o) => (o.textContent ?? '').trim())).toEqual([
        'Conta corrente',
        'Carteira',
        'Poupança',
        'Investimento',
        'Cartão de crédito',
      ]);
      await clicar(harness.fixture, opcoesAbertas()[0]);
    });

    it('cartão de crédito: rótulo "Fatura em aberto" e "Devo" por padrão', async () => {
      await abrir('/contas/nova');
      expect(rotuloDoSaldo()).toBe('Saldo inicial');
      expect(devoMarcado()).toBe(false);

      await escolher(harness.fixture, 'tipo', 'Cartão de crédito');
      expect(rotuloDoSaldo()).toBe('Fatura em aberto');
      expect(devoMarcado()).toBe(true);

      preencher(harness.fixture, 'nome', 'Nubank');
      preencher(harness.fixture, 'saldoInicial', '1.500');
      const requisicao = await salvarEsperando('POST', URL_CONTAS);
      expect(requisicao.request.body).toEqual(
        expect.objectContaining({ tipo: 'CARTAO_CREDITO', saldoInicial: '-1500.00' }),
      );
      requisicao.flush(NUBANK);
    });

    it('trocar o cartão por outro tipo volta para "Tenho"', async () => {
      await abrir('/contas/nova');
      await escolher(harness.fixture, 'tipo', 'Cartão de crédito');
      await escolher(harness.fixture, 'tipo', 'Poupança');
      expect(devoMarcado()).toBe(false);
      expect(rotuloDoSaldo()).toBe('Saldo inicial');
    });

    it('cartão com crédito: o usuário escolhe "Tenho" e o valor vai positivo', async () => {
      await abrir('/contas/nova');
      await escolher(harness.fixture, 'tipo', 'Cartão de crédito');
      await clicar(harness.fixture, botao('Tenho'));
      preencher(harness.fixture, 'nome', 'Nubank');
      preencher(harness.fixture, 'saldoInicial', '20');

      const requisicao = await salvarEsperando('POST', URL_CONTAS);
      expect(requisicao.request.body.saldoInicial).toBe('20.00');
      requisicao.flush(NUBANK);
    });

    it('depois que o usuário mexeu no seletor, trocar o tipo não muda a escolha dele', async () => {
      await abrir('/contas/nova');
      await clicar(harness.fixture, botao('Devo'));
      await escolher(harness.fixture, 'tipo', 'Poupança');
      expect(devoMarcado()).toBe(true);
    });

    it('campos vazios: mostra "Campo obrigatório." e não chama a API', async () => {
      await abrir('/contas/nova');
      await enviar(harness.fixture);
      expect(texto(harness.fixture, '.campo-do-saldo mat-error')).toBe('Campo obrigatório.');
      http.expectNone(URL_CONTAS);
    });

    it('valor com sinal de menos: a mensagem aparece embaixo do campo, sem chamar a API', async () => {
      await abrir('/contas/nova');
      preencher(harness.fixture, 'nome', 'Conta');
      preencher(harness.fixture, 'saldoInicial', '-10');
      await enviar(harness.fixture);
      expect(texto(harness.fixture, '.campo-do-saldo mat-error')).toBe(
        'Digite o valor sem o sinal de menos.',
      );
      http.expectNone(URL_CONTAS);
    });

    it('400 com campos: cada mensagem da API vai para o campo de mesmo nome', async () => {
      await abrir('/contas/nova');
      preencher(harness.fixture, 'nome', 'Conta');
      preencher(harness.fixture, 'saldoInicial', '10');
      const requisicao = await salvarEsperando('POST', URL_CONTAS);
      requisicao.flush(
        corpoDeErro(400, 'Dados inválidos', [
          { campo: 'saldoInicial', mensagem: 'O saldo inicial deve ter no máximo 13 dígitos' },
          { campo: 'dataSaldoInicial', mensagem: 'A data do saldo inicial é obrigatória' },
        ]),
        { status: 400, statusText: 'Bad Request' },
      );
      await harness.fixture.whenStable();

      expect(texto(harness.fixture, '.campo-do-saldo mat-error')).toBe(
        'O saldo inicial deve ter no máximo 13 dígitos',
      );
      expect(harness.fixture.nativeElement.textContent).toContain(
        'A data do saldo inicial é obrigatória',
      );
      expect(texto(harness.fixture, '.recado-de-erro')).toBeNull();
      expect(TestBed.inject(Router).url).toBe('/contas/nova');
    });

    it('400 sem campos: a mensagem da API aparece no topo', async () => {
      await abrir('/contas/nova');
      preencher(harness.fixture, 'nome', 'Conta');
      preencher(harness.fixture, 'saldoInicial', '10');
      (await salvarEsperando('POST', URL_CONTAS)).flush(
        corpoDeErro(400, 'Corpo da requisição ausente ou com JSON inválido.'),
        { status: 400, statusText: 'Bad Request' },
      );
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '.recado-de-erro')).toBe(
        'Corpo da requisição ausente ou com JSON inválido.',
      );
    });
  });

  describe('editar', () => {
    it('carrega a conta: valor negativo aparece como "Devo" com o valor sem sinal', async () => {
      await editarONubank();
      expect(texto(harness.fixture, 'h1')).toBe('Editar conta');
      expect(campo('nome').value).toBe('Nubank');
      expect(campo('saldoInicial').value).toBe('1.500,00');
      expect(campo('dataSaldoInicial').value).toBe('2026-06-01');
      expect(devoMarcado()).toBe(true);
      expect(rotuloDoSaldo()).toBe('Fatura em aberto');
    });

    it('salva com PUT, mantendo o sinal', async () => {
      await editarONubank();
      preencher(harness.fixture, 'nome', 'Nubank Roxinho');

      const requisicao = await salvarEsperando('PUT', `${URL_CONTAS}/5`);
      expect(requisicao.request.body).toEqual({
        nome: 'Nubank Roxinho',
        tipo: 'CARTAO_CREDITO',
        saldoInicial: '-1500.00',
        dataSaldoInicial: '2026-06-01',
      });
      requisicao.flush(NUBANK);
      await harness.fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe('/contas');
    });

    it('conta positiva aparece como "Tenho"; trocar o tipo ao editar não muda o sinal', async () => {
      await editarONubank({ ...NUBANK, tipo: 'CORRENTE', saldoInicial: 250.5 });
      expect(devoMarcado()).toBe(false);
      expect(campo('saldoInicial').value).toBe('250,50');

      await escolher(harness.fixture, 'tipo', 'Cartão de crédito');
      expect(devoMarcado()).toBe(false);
      const requisicao = await salvarEsperando('PUT', `${URL_CONTAS}/5`);
      expect(requisicao.request.body.saldoInicial).toBe('250.50');
      requisicao.flush(NUBANK);
    });

    it('404 ao abrir: "não existe mais", com o caminho de volta', async () => {
      await abrir('/contas/5/editar');
      http
        .expectOne(`${URL_CONTAS}/5`)
        .flush(corpoDeErro(404, 'Conta não encontrada com o ID: 5'), {
          status: 404,
          statusText: 'Not Found',
        });
      await harness.fixture.whenStable();

      expect(texto(harness.fixture, '[role="alert"] p')).toContain('Esta conta não existe mais');
      expect(botao('Voltar para Contas').getAttribute('href')).toBe('/contas');
      expect(harness.fixture.nativeElement.querySelector('form')).toBeNull();
    });

    it('404 ao salvar (excluída em outra aba): mesmo aviso', async () => {
      await editarONubank();
      (await salvarEsperando('PUT', `${URL_CONTAS}/5`)).flush(
        corpoDeErro(404, 'Conta não encontrada com o ID: 5'),
        { status: 404, statusText: 'Not Found' },
      );
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '[role="alert"] p')).toContain('Esta conta não existe mais');
    });

    it('id que não é número: "não existe mais", sem chamar a API', async () => {
      await abrir('/contas/abc/editar');
      expect(texto(harness.fixture, '[role="alert"] p')).toContain('Esta conta não existe mais');
      http.expectNone(`${URL_CONTAS}/abc`);
    });

    it('falha ao carregar (sem conexão): "Tentar de novo" carrega de novo', async () => {
      await abrir('/contas/5/editar');
      http.expectOne(`${URL_CONTAS}/5`).error(new ProgressEvent('error'));
      await harness.fixture.whenStable();
      expect(texto(harness.fixture, '[role="alert"] p')).toBe('Não foi possível carregar a conta.');

      await clicar(harness.fixture, botao('Tentar de novo'));
      http.expectOne(`${URL_CONTAS}/5`).flush(NUBANK);
      await harness.fixture.whenStable();
      expect(campo('nome').value).toBe('Nubank');
    });
  });

  describe('toque duplo e alterações não salvas', () => {
    beforeEach(() => {
      // O aviso de alterações só vale com a sessão aberta (ver alteracoesNaoSalvasGuard).
      logar(TestBed.inject(AutenticacaoService), http);
    });

    function preencherUmaConta(): void {
      preencher(harness.fixture, 'nome', 'Banco');
      preencher(harness.fixture, 'saldoInicial', '10');
    }

    it('toque duplo em Salvar: um POST só', async () => {
      await abrir('/contas/nova');
      preencherUmaConta();
      const salvar = botao('Salvar') as HTMLButtonElement;
      // Os dois toques chegam antes de a tela desabilitar o botão.
      salvar.click();
      salvar.click();
      await harness.fixture.whenStable();

      const pedido = http.expectOne({ method: 'POST', url: URL_CONTAS });
      expect(salvar.disabled).toBe(true);
      pedido.flush({ ...NUBANK, id: 9 }, { status: 201, statusText: 'Created' });
      await harness.fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe('/contas');
    });

    it('sair com algo digitado pergunta; "Continuar editando" fica, "Descartar" sai', async () => {
      await abrir('/contas/nova');
      preencherUmaConta();

      // Sem esperar a tela ficar estável: a navegação fica parada no diálogo até a resposta.
      botao('Cancelar').click();
      await vi.waitFor(() => expect(dialogo()?.textContent).toContain('Descartar as alterações?'));
      botao('Continuar editando', dialogo()!).click();
      await esperarDialogoFechar(harness.fixture);
      expect(TestBed.inject(Router).url).toBe('/contas/nova');

      botao('Cancelar').click();
      await vi.waitFor(() => expect(dialogo()?.textContent).toContain('Descartar'));
      botao('Descartar', dialogo()!).click();
      await esperarDialogoFechar(harness.fixture);
      expect(TestBed.inject(Router).url).toBe('/contas');
    });

    it('sem nada digitado, sai sem perguntar', async () => {
      await editarONubank();
      await clicar(harness.fixture, botao('Cancelar'));
      expect(dialogo()).toBeNull();
      expect(TestBed.inject(Router).url).toBe('/contas');
    });

    it('depois de salvar, volta para a lista sem perguntar', async () => {
      await abrir('/contas/nova');
      preencherUmaConta();
      (await salvarEsperando('POST', URL_CONTAS)).flush(
        { ...NUBANK, id: 9 },
        { status: 201, statusText: 'Created' },
      );
      await harness.fixture.whenStable();
      expect(dialogo()).toBeNull();
      expect(TestBed.inject(Router).url).toBe('/contas');
    });

    it('fechar a aba ou recarregar com algo digitado: o navegador avisa', async () => {
      await abrir('/contas/nova');
      const intocado = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(intocado);
      expect(intocado.defaultPrevented).toBe(false);

      preencherUmaConta();
      const alterado = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(alterado);
      expect(alterado.defaultPrevented).toBe(true);
    });
  });
});
