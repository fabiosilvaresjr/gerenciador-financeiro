import { Params } from '@angular/router';

/**
 * Para onde ir depois do login (o parâmetro ?voltar=).
 *
 * Só aceita um caminho dentro do app ("/contas"). Um endereço de fora ("https://...", "//site" ou
 * "/\site", que o navegador lê como outro site) vira "/": senão, um link malicioso para o nosso
 * login mandaria o usuário, já logado, para outro site.
 */
export function rotaDeVolta(valor: string | null | undefined): string {
  if (!valor || !valor.startsWith('/') || valor.startsWith('//') || valor.startsWith('/\\')) {
    return '/';
  }
  return valor;
}

/** Parâmetros do link para o login, guardando a rota atual (exceto a inicial e o próprio login). */
export function parametrosDeVolta(urlAtual: string): Params {
  if (urlAtual === '/' || urlAtual === '' || urlAtual.startsWith('/login')) {
    return {};
  }
  return { voltar: urlAtual };
}
