/** Corpo do login e do refresh (JwtResponseDTO). O refresh token não vem aqui: fica no cookie. */
export interface RespostaLogin {
  token: string;
  tipo: string;
  id: number;
  username: string;
  email: string;
  roles: string[];
}

export interface Usuario {
  id: number;
  username: string;
  email: string;
}

export interface DadosLogin {
  username: string;
  password: string;
}

export interface DadosCadastro {
  username: string;
  email: string;
  password: string;
}

/**
 * verificando: o app acabou de abrir e ainda espera o /refresh inicial;
 * autenticado: tem access token em memória; anonimo: precisa entrar.
 */
export type EstadoSessao = 'verificando' | 'autenticado' | 'anonimo';
