import { Route } from '@angular/router';
import { routes } from './app.routes';
import { autenticadoGuard } from './core/autenticacao/guards';
import { ListaDeCategorias } from './paginas/categorias/lista-de-categorias';
import { FormularioDeConta } from './paginas/contas/formulario-de-conta';
import { ListaDeContas } from './paginas/contas/lista-de-contas';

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
});
