import { Route } from '@angular/router';
import { routes } from './app.routes';
import { alteracoesNaoSalvasGuard } from './compartilhado/alteracoes-nao-salvas.guard';
import { autenticadoGuard } from './core/autenticacao/guards';
import { ListaDeCategorias } from './paginas/categorias/lista-de-categorias';
import { FormularioDeConta } from './paginas/contas/formulario-de-conta';
import { ListaDeContas } from './paginas/contas/lista-de-contas';
import { FormularioDeTransacao } from './paginas/transacoes/formulario-de-transacao';
import { ListaDeTransacoes } from './paginas/transacoes/lista-de-transacoes';

describe('rotas', () => {
  const casca = routes.find((r) => r.path === '' && r.children) as Route;

  async function componenteDe(caminho: string): Promise<unknown> {
    const rota = casca.children!.find((r) => r.path === caminho);
    return rota?.loadComponent?.();
  }

  it('as telas de contas e categorias ficam dentro da casca, que exige login', async () => {
    expect(casca.canActivate).toEqual([autenticadoGuard]);
    expect(await componenteDe('contas')).toBe(ListaDeContas);
    expect(await componenteDe('contas/nova')).toBe(FormularioDeConta);
    expect(await componenteDe('contas/:id/editar')).toBe(FormularioDeConta);
    expect(await componenteDe('categorias')).toBe(ListaDeCategorias);
  });

  it('as telas de transações também ficam dentro da casca', async () => {
    expect(await componenteDe('transacoes')).toBe(ListaDeTransacoes);
    expect(await componenteDe('transacoes/nova')).toBe(FormularioDeTransacao);
    expect(await componenteDe('transacoes/:id/editar')).toBe(FormularioDeTransacao);
  });

  it('os formulários avisam antes de perder alterações; as listas não', () => {
    const guardDe = (caminho: string) =>
      casca.children!.find((r) => r.path === caminho)?.canDeactivate;
    for (const caminho of [
      'transacoes/nova',
      'transacoes/:id/editar',
      'contas/nova',
      'contas/:id/editar',
    ]) {
      expect(guardDe(caminho)).toEqual([alteracoesNaoSalvasGuard]);
    }
    expect(guardDe('transacoes')).toBeUndefined();
    expect(guardDe('contas')).toBeUndefined();
  });
});
