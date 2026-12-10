import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export type TipoConta = 'CORRENTE' | 'CARTEIRA' | 'POUPANCA' | 'INVESTIMENTO' | 'CARTAO_CREDITO';

/** Os tipos na ordem em que aparecem no formulário, com o nome para o usuário. */
export const TIPOS_DE_CONTA: { valor: TipoConta; rotulo: string }[] = [
  { valor: 'CORRENTE', rotulo: 'Conta corrente' },
  { valor: 'CARTEIRA', rotulo: 'Carteira' },
  { valor: 'POUPANCA', rotulo: 'Poupança' },
  { valor: 'INVESTIMENTO', rotulo: 'Investimento' },
  { valor: 'CARTAO_CREDITO', rotulo: 'Cartão de crédito' },
];

export function rotuloDoTipo(tipo: TipoConta): string {
  return TIPOS_DE_CONTA.find((t) => t.valor === tipo)?.rotulo ?? tipo;
}

/** Uma conta como a API devolve (ContaResponseDTO). Os valores vêm prontos: o front não calcula. */
export interface Conta {
  id: number;
  nome: string;
  tipo: TipoConta;
  saldoInicial: number;
  /** AAAA-MM-DD */
  dataSaldoInicial: string;
  /** Calculado pela API: saldo inicial + movimentos entre a data do saldo inicial e hoje. */
  saldoAtual: number;
  /** Transações com data anterior à dataSaldoInicial (não entram no saldo). */
  transacoesForaDoSaldo: number;
}

/** O corpo do POST e do PUT (ContaRequestDTO). O saldo vai como texto: "-1500.00". */
export interface DadosDaConta {
  nome: string;
  tipo: TipoConta;
  saldoInicial: string;
  dataSaldoInicial: string;
}

const URL = '/api/contas';

@Injectable({ providedIn: 'root' })
export class ContasService {
  private readonly http = inject(HttpClient);

  listar(): Observable<Conta[]> {
    return this.http.get<Conta[]>(URL);
  }

  buscar(id: number): Observable<Conta> {
    return this.http.get<Conta>(`${URL}/${id}`);
  }

  criar(dados: DadosDaConta): Observable<Conta> {
    return this.http.post<Conta>(URL, dados);
  }

  atualizar(id: number, dados: DadosDaConta): Observable<Conta> {
    return this.http.put<Conta>(`${URL}/${id}`, dados);
  }

  excluir(id: number): Observable<void> {
    return this.http.delete<void>(`${URL}/${id}`);
  }
}
