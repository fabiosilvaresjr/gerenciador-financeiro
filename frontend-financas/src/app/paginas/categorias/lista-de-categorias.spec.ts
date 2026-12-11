import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  AvisosFalsos,
  conferirRequisicoes,
  corpoDeErro,
  providersDeTeste,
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
import { registrarIcones } from '../../core/icones';
import { AvisosService } from '../../core/erros/avisos.service';
import { Categoria } from '../../dados/categorias';
import {
  EXPLICACAO_ARQUIVAR,
  EXPLICACAO_JA_ARQUIVADA,
  ListaDeCategorias,
} from './lista-de-categorias';

const URL_CATEGORIAS = '/api/categorias';
const MENSAGEM_409 =
  'A categoria possui transações e não pode ser excluída. Arquive a categoria em vez de excluí-la.';

function categoria(id: number, nome: string, extra: Partial<Categoria> = {}): Categoria {
  return { id, nome, arquivada: false, semCategoria: false, ...extra };
}

const SEM_CATEGORIA = categoria(9, 'Sem categoria', { semCategoria: true });
const ATIVAS = [
  categoria(1, 'Transporte'),
  SEM_CATEGORIA,
  categoria(2, 'alimentação'),
  categoria(3, 'Água e luz'),
];

describe('ListaDeCategorias', () => {
  const rotas: Routes = [{ path: 'categorias', component: ListaDeCategorias }];
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: providersDeTeste(rotas) });
    TestBed.runInInjectionContext(registrarIcones);
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/categorias', ListaDeCategorias);
  });

  afterEach(() => conferirRequisicoes(http));

  function pedidoDaLista(): TestRequest {
    return http.expectOne((r) => r.method === 'GET' && r.url === URL_CATEGORIAS);
  }

  async function responderLista(categorias: Categoria[]): Promise<void> {
    pedidoDaLista().flush(categorias);
    await harness.fixture.whenStable();
  }

  function nomes(): string[] {
    return textos(harness.fixture, '.nome-da-categoria');
  }

  function avisos(): AvisosFalsos {
    return TestBed.inject(AvisosService) as unknown as AvisosFalsos;
  }

  /** Abre o menu ⋮ da categoria e clica na ação. */
  async function acao(nome: string, textoDaAcao: string): Promise<void> {
    const gatilho = harness.fixture.nativeElement.querySelector(
      `button[aria-label="Ações da categoria ${nome}"]`,
    ) as HTMLElement;
    await clicar(harness.fixture, gatilho);
    await clicar(harness.fixture, botao(textoDaAcao));
  }

  it('lista em ordem alfabética do português, com a "Sem categoria" por último', async () => {
    const pedido = pedidoDaLista();
    expect(pedido.request.urlWithParams).toBe(URL_CATEGORIAS); // só as ativas
    pedido.flush(ATIVAS);
    await harness.fixture.whenStable();
    expect(nomes()).toEqual(['Água e luz', 'alimentação', 'Transporte', 'Sem categoria']);
  });

  it('"Sem categoria" não tem ações, e tem a explicação', async () => {
    await responderLista(ATIVAS);
    const linhas = harness.fixture.nativeElement.querySelectorAll('.categoria');
    const ultima = linhas[linhas.length - 1] as HTMLElement;
    expect(ultima.querySelector('button')).toBeNull();
    expect(ultima.textContent).toContain('Recebe as transações sem categoria');
    expect(harness.fixture.nativeElement.querySelectorAll('button.acoes').length).toBe(3);
  });

  it('"Mostrar arquivadas" pede todas à API e marca as arquivadas', async () => {
    await responderLista(ATIVAS);
    const chave = harness.fixture.nativeElement.querySelector('mat-slide-toggle button');
    await clicar(harness.fixture, chave);

    const pedido = pedidoDaLista();
    expect(pedido.request.urlWithParams).toBe(`${URL_CATEGORIAS}?incluirArquivadas=true`);
    pedido.flush([...ATIVAS, categoria(4, 'Academia', { arquivada: true })]);
    await harness.fixture.whenStable();

    expect(nomes()[0]).toBe('Academia');
    expect(textos(harness.fixture, '.etiqueta')).toEqual(['Arquivada']);
  });

  it('falha ao carregar: "Tentar de novo"', async () => {
    pedidoDaLista().error(new ProgressEvent('error'));
    await harness.fixture.whenStable();
    expect(texto(harness.fixture, '[role="alert"] p')).toBe(
      'Não foi possível carregar as categorias.',
    );
    await clicar(harness.fixture, botao('Tentar de novo'));
    await responderLista(ATIVAS);
    expect(nomes()).toHaveLength(4);
  });

  describe('criar e renomear (diálogo)', () => {
    beforeEach(() => responderLista(ATIVAS));

    function preencherNoDialogo(valor: string): void {
      const campo = dialogo()!.querySelector('input[formControlName="nome"]') as HTMLInputElement;
      campo.value = valor;
      campo.dispatchEvent(new Event('input'));
    }

    it('cria: a categoria nova entra na lista, na ordem', async () => {
      await clicar(harness.fixture, botao('Nova categoria'));
      await esperarDialogo(harness.fixture);
      expect(dialogo()!.textContent).toContain('Nova categoria');
      preencherNoDialogo('Lazer');
      await clicar(harness.fixture, botao('Salvar', dialogo()!));

      const pedido = http.expectOne({ method: 'POST', url: URL_CATEGORIAS });
      expect(pedido.request.body).toEqual({ nome: 'Lazer' });
      pedido.flush(categoria(10, 'Lazer'), { status: 201, statusText: 'Created' });
      await esperarDialogoFechar(harness.fixture);

      expect(nomes()).toEqual([
        'Água e luz',
        'alimentação',
        'Lazer',
        'Transporte',
        'Sem categoria',
      ]);
      expect(avisos().informacoes).toEqual(['Categoria salva']);
    });

    it('toque duplo em Salvar: um POST só', async () => {
      await clicar(harness.fixture, botao('Nova categoria'));
      await esperarDialogo(harness.fixture);
      preencherNoDialogo('Lazer');
      const salvar = botao('Salvar', dialogo()!);
      // Os dois toques chegam antes de a tela desabilitar o botão.
      salvar.click();
      salvar.click();
      await harness.fixture.whenStable();

      http
        .expectOne({ method: 'POST', url: URL_CATEGORIAS })
        .flush(categoria(10, 'Lazer'), { status: 201, statusText: 'Created' });
      await esperarDialogoFechar(harness.fixture);
      expect(nomes()).toContain('Lazer');
    });

    it('renomeia: o diálogo vem preenchido e o nome muda na lista', async () => {
      await acao('Transporte', 'Renomear');
      await esperarDialogo(harness.fixture);
      const campo = dialogo()!.querySelector('input') as HTMLInputElement;
      expect(campo.value).toBe('Transporte');
      preencherNoDialogo('Carro');
      await clicar(harness.fixture, botao('Salvar', dialogo()!));

      const pedido = http.expectOne({ method: 'PUT', url: `${URL_CATEGORIAS}/1` });
      expect(pedido.request.body).toEqual({ nome: 'Carro' });
      pedido.flush(categoria(1, 'Carro'));
      await esperarDialogoFechar(harness.fixture);
      expect(nomes()).toEqual(['Água e luz', 'alimentação', 'Carro', 'Sem categoria']);
    });

    it('nome vazio: "Campo obrigatório." no diálogo, sem chamar a API', async () => {
      await clicar(harness.fixture, botao('Nova categoria'));
      await esperarDialogo(harness.fixture);
      await clicar(harness.fixture, botao('Salvar', dialogo()!));
      expect(dialogo()!.querySelector('mat-error')?.textContent?.trim()).toBe('Campo obrigatório.');
      http.expectNone({ method: 'POST' });
    });

    it('400 com campos: a mensagem fica embaixo do campo e o diálogo continua aberto', async () => {
      await clicar(harness.fixture, botao('Nova categoria'));
      await esperarDialogo(harness.fixture);
      preencherNoDialogo('x'.repeat(5));
      await clicar(harness.fixture, botao('Salvar', dialogo()!));
      http
        .expectOne({ method: 'POST', url: URL_CATEGORIAS })
        .flush(
          corpoDeErro(400, 'Dados inválidos', [
            { campo: 'nome', mensagem: 'O nome da categoria é obrigatório' },
          ]),
          { status: 400, statusText: 'Bad Request' },
        );
      await harness.fixture.whenStable();
      expect(dialogo()!.querySelector('mat-error')?.textContent?.trim()).toBe(
        'O nome da categoria é obrigatório',
      );
    });

    it('409 sem campos: a mensagem aparece no topo do diálogo', async () => {
      await acao('Transporte', 'Renomear');
      await esperarDialogo(harness.fixture);
      await clicar(harness.fixture, botao('Salvar', dialogo()!));
      http
        .expectOne({ method: 'PUT', url: `${URL_CATEGORIAS}/1` })
        .flush(corpoDeErro(409, 'Conflito qualquer'), { status: 409, statusText: 'Conflict' });
      await harness.fixture.whenStable();
      expect(dialogo()!.querySelector('.recado-de-erro')?.textContent?.trim()).toBe(
        'Conflito qualquer',
      );
    });

    it('404 (excluída em outra aba): fecha o diálogo, avisa e recarrega', async () => {
      await acao('Transporte', 'Renomear');
      await esperarDialogo(harness.fixture);
      await clicar(harness.fixture, botao('Salvar', dialogo()!));
      http
        .expectOne({ method: 'PUT', url: `${URL_CATEGORIAS}/1` })
        .flush(corpoDeErro(404, 'Categoria não encontrada com o ID: 1'), {
          status: 404,
          statusText: 'Not Found',
        });
      await esperarDialogoFechar(harness.fixture);
      expect(avisos().informacoes).toEqual(['Esta categoria já não existia.']);
      await responderLista(ATIVAS.filter((c) => c.id !== 1));
      expect(nomes()).not.toContain('Transporte');
    });
  });

  describe('arquivar e desarquivar', () => {
    it('arquivar some da lista de ativas, com o aviso', async () => {
      await responderLista(ATIVAS);
      await acao('Transporte', 'Arquivar');
      http
        .expectOne({ method: 'PATCH', url: `${URL_CATEGORIAS}/1/arquivar` })
        .flush(categoria(1, 'Transporte', { arquivada: true }));
      await harness.fixture.whenStable();
      expect(nomes()).not.toContain('Transporte');
      expect(avisos().informacoes).toEqual(['Categoria arquivada']);
    });

    it('com as arquivadas à mostra, arquivar só marca; desarquivar desmarca', async () => {
      await responderLista(ATIVAS);
      await clicar(
        harness.fixture,
        harness.fixture.nativeElement.querySelector('mat-slide-toggle button'),
      );
      await responderLista(ATIVAS);

      await acao('Transporte', 'Arquivar');
      http
        .expectOne({ method: 'PATCH', url: `${URL_CATEGORIAS}/1/arquivar` })
        .flush(categoria(1, 'Transporte', { arquivada: true }));
      await harness.fixture.whenStable();
      expect(textos(harness.fixture, '.etiqueta')).toEqual(['Arquivada']);

      await acao('Transporte', 'Desarquivar');
      http
        .expectOne({ method: 'PATCH', url: `${URL_CATEGORIAS}/1/desarquivar` })
        .flush(categoria(1, 'Transporte'));
      await harness.fixture.whenStable();
      expect(textos(harness.fixture, '.etiqueta')).toEqual([]);
      expect(avisos().informacoes).toEqual(['Categoria arquivada', 'Categoria desarquivada']);
    });

    it('enquanto arquiva, as ações da categoria ficam desabilitadas', async () => {
      await responderLista(ATIVAS);
      await acao('Transporte', 'Arquivar');
      const gatilho = harness.fixture.nativeElement.querySelector(
        'button[aria-label="Ações da categoria Transporte"]',
      ) as HTMLButtonElement;
      expect(gatilho.disabled).toBe(true);

      http
        .expectOne({ method: 'PATCH', url: `${URL_CATEGORIAS}/1/arquivar` })
        .flush(corpoDeErro(409, 'Não pode'), { status: 409, statusText: 'Conflict' });
      await harness.fixture.whenStable();
      expect(gatilho.disabled).toBe(false);
    });

    it('erro 4xx ao arquivar: a mensagem da API vai para o aviso geral', async () => {
      await responderLista(ATIVAS);
      await acao('Transporte', 'Arquivar');
      http
        .expectOne({ method: 'PATCH', url: `${URL_CATEGORIAS}/1/arquivar` })
        .flush(corpoDeErro(409, 'Não pode'), { status: 409, statusText: 'Conflict' });
      await harness.fixture.whenStable();
      expect(avisos().mensagens).toEqual(['Não pode']);
      expect(nomes()).toContain('Transporte');
    });
  });

  describe('excluir', () => {
    async function confirmarExclusao(nome: string): Promise<void> {
      await acao(nome, 'Excluir');
      await esperarDialogo(harness.fixture);
      expect(dialogo()!.textContent).toContain(`Excluir a categoria "${nome}"?`);
      await clicar(harness.fixture, botao('Excluir', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
    }

    function responder409(id: number): void {
      http
        .expectOne({ method: 'DELETE', url: `${URL_CATEGORIAS}/${id}` })
        .flush(corpoDeErro(409, MENSAGEM_409), { status: 409, statusText: 'Conflict' });
    }

    it('204: some da lista, com o aviso', async () => {
      await responderLista(ATIVAS);
      await confirmarExclusao('Transporte');
      http
        .expectOne({ method: 'DELETE', url: `${URL_CATEGORIAS}/1` })
        .flush(null, { status: 204, statusText: 'No Content' });
      await harness.fixture.whenStable();
      expect(nomes()).not.toContain('Transporte');
      expect(avisos().informacoes).toEqual(['Categoria excluída']);
    });

    it('cancelar a confirmação não chama a API', async () => {
      await responderLista(ATIVAS);
      await acao('Transporte', 'Excluir');
      await esperarDialogo(harness.fixture);
      await clicar(harness.fixture, botao('Cancelar', dialogo()!));
      await esperarDialogoFechar(harness.fixture);
      http.expectNone({ method: 'DELETE' });
    });

    it('409 (com transações): explica e oferece "Arquivar", que arquiva', async () => {
      await responderLista(ATIVAS);
      await confirmarExclusao('Transporte');
      responder409(1);

      const aviso = await esperarDialogo(harness.fixture);
      expect(aviso.textContent).toContain(MENSAGEM_409);
      expect(aviso.textContent).toContain(EXPLICACAO_ARQUIVAR);
      await clicar(harness.fixture, botao('Arquivar', aviso));
      await esperarDialogoFechar(harness.fixture);

      http
        .expectOne({ method: 'PATCH', url: `${URL_CATEGORIAS}/1/arquivar` })
        .flush(categoria(1, 'Transporte', { arquivada: true }));
      await harness.fixture.whenStable();
      expect(nomes()).not.toContain('Transporte');
      expect(avisos().informacoes).toEqual(['Categoria arquivada']);
    });

    it('409 e o usuário desiste: nada é arquivado', async () => {
      await responderLista(ATIVAS);
      await confirmarExclusao('Transporte');
      responder409(1);
      await clicar(harness.fixture, botao('Cancelar', await esperarDialogo(harness.fixture)));
      await esperarDialogoFechar(harness.fixture);
      http.expectNone({ method: 'PATCH' });
      expect(nomes()).toContain('Transporte');
    });

    it('409 numa categoria já arquivada: explica, sem o botão "Arquivar"', async () => {
      await responderLista(ATIVAS);
      await clicar(
        harness.fixture,
        harness.fixture.nativeElement.querySelector('mat-slide-toggle button'),
      );
      await responderLista([...ATIVAS, categoria(4, 'Academia', { arquivada: true })]);

      await confirmarExclusao('Academia');
      responder409(4);
      const aviso = await esperarDialogo(harness.fixture);
      expect(aviso.textContent).toContain(EXPLICACAO_JA_ARQUIVADA);
      expect(() => botao('Arquivar', aviso)).toThrow();
      await clicar(harness.fixture, botao('Entendi', aviso));
      await esperarDialogoFechar(harness.fixture);
    });
  });
});
