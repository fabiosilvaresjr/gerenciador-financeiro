import { HttpErrorResponse } from '@angular/common/http';

/** Um campo com erro, como vem na lista "campos" dos 400 da API. */
export interface CampoComErro {
  campo: string;
  mensagem: string;
}

export const MENSAGEM_SEM_CONEXAO =
  'Não foi possível falar com o servidor. Confira a conexão e tente de novo.';
export const MENSAGEM_ERRO_NO_SERVIDOR = 'Erro no servidor. Tente de novo em alguns instantes.';

/**
 * Erro de uma chamada à API, já traduzido para o que as telas precisam: o status, uma mensagem
 * que pode ser mostrada ao usuário e os campos com erro (só nos 400 de dados inválidos).
 *
 * A API devolve todos os erros no mesmo formato (item 18):
 * { timestamp, status, error, message, path, campos? }. Só este arquivo conhece esse formato;
 * as telas recebem sempre um ErroApi (nunca um HttpErrorResponse).
 */
export class ErroApi {
  constructor(
    readonly status: number,
    readonly mensagem: string,
    readonly campos: CampoComErro[] = [],
  ) {}

  /**
   * Sem conexão (status 0), servidor fora do ar atrás do proxy (502, 503, 504) ou erro interno
   * (5xx). Esses erros não dependem do que o usuário digitou: viram um aviso geral na tela.
   */
  get falhaDoServidor(): boolean {
    return this.status === 0 || this.status >= 500;
  }

  static de(resposta: HttpErrorResponse): ErroApi {
    const status = resposta.status;
    if (status === 0 || status === 502 || status === 503 || status === 504) {
      return new ErroApi(status, MENSAGEM_SEM_CONEXAO);
    }
    if (status >= 500) {
      // Nunca mostra o texto do servidor num 500: pode ser mensagem de biblioteca.
      return new ErroApi(status, MENSAGEM_ERRO_NO_SERVIDOR);
    }
    const corpo = resposta.error;
    const mensagem =
      typeof corpo?.message === 'string' && corpo.message !== ''
        ? corpo.message
        : mensagemPadrao(status);
    const campos: CampoComErro[] = Array.isArray(corpo?.campos) ? corpo.campos.filter(ehCampo) : [];
    return new ErroApi(status, mensagem, campos);
  }
}

// Para quando a resposta não tem o corpo da API (ex.: 406 sem corpo, resposta de um proxy).
function mensagemPadrao(status: number): string {
  switch (status) {
    case 400:
      return 'Dados inválidos.';
    case 401:
      return 'Não autorizado.';
    case 403:
      return 'Acesso negado.';
    case 404:
      return 'Não encontrado.';
    case 409:
      return 'A operação conflita com os dados existentes.';
    default:
      return 'Não foi possível concluir a operação.';
  }
}

function ehCampo(item: unknown): item is CampoComErro {
  const campo = item as CampoComErro | null;
  return typeof campo?.campo === 'string' && typeof campo.mensagem === 'string';
}
