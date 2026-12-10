import { Routes } from '@angular/router';
import { anonimoGuard, autenticadoGuard } from './core/autenticacao/guards';

// loadComponent: cada tela é baixada só quando o usuário vai até ela (o app abre mais rápido,
// o que conta no celular).
export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./paginas/login/login').then((m) => m.Login),
    canActivate: [anonimoGuard],
    title: 'Entrar · Finanças',
  },
  {
    path: 'cadastro',
    loadComponent: () => import('./paginas/cadastro/cadastro').then((m) => m.Cadastro),
    canActivate: [anonimoGuard],
    title: 'Criar uma conta · Finanças',
  },
  {
    // Tudo o que exige login fica dentro da casca (barra do topo + menu).
    path: '',
    loadComponent: () => import('./layout/casca').then((m) => m.Casca),
    canActivate: [autenticadoGuard],
    children: [
      {
        path: '',
        loadComponent: () => import('./paginas/inicio/inicio').then((m) => m.Inicio),
        title: 'Início · Finanças',
      },
      {
        path: 'contas',
        loadComponent: () =>
          import('./paginas/contas/lista-de-contas').then((m) => m.ListaDeContas),
        title: 'Contas · Finanças',
      },
      {
        path: 'contas/nova',
        loadComponent: () =>
          import('./paginas/contas/formulario-de-conta').then((m) => m.FormularioDeConta),
        title: 'Nova conta · Finanças',
      },
      {
        path: 'contas/:id/editar',
        loadComponent: () =>
          import('./paginas/contas/formulario-de-conta').then((m) => m.FormularioDeConta),
        title: 'Editar conta · Finanças',
      },
      {
        path: 'categorias',
        loadComponent: () =>
          import('./paginas/categorias/lista-de-categorias').then((m) => m.ListaDeCategorias),
        title: 'Categorias · Finanças',
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
