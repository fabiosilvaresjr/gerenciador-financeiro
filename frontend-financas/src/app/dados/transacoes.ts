import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Categoria } from './categorias';
import { TipoConta } from './contas';

export type TipoTransacao = 'DESPESA' | 'RECEITA' | 'TRANSFERENCIA';

/** Os tipos na ordem do seletor do formulário (despesa primeiro: é o lançamento do dia a dia). */
export const TIPOS_DE_TRANSACAO: { valor: TipoTransacao; rotulo: string }[] = [
  { valor: 'DESPESA', rotulo: 'Despesa' },
  { valor: 'RECEITA', rotulo: 'Receita' },
  { valor: 'TRANSFERENCIA', rotulo: 'Transferência' },
];

/** A conta dentro de uma transação (ContaResumoDTO): sem saldo, para a API não calcular um por linha. */
export interface ContaResumida {
  id: number;
  nome: string;
  tipo: TipoConta;
}

/** Uma transação como a API devolve (TransacaoResponseDTO). */
export interface Transacao {
  id: number;
  descricao: string;
  /** Sempre positivo; o tipo diz se entra ou sai. */
  valor: number;
  /** AAAA-MM-DD */
  data: string;
  tipo: TipoTransacao;
  /** null na transferência (ela não tem categoria). */
  categoria: Categoria | null;
  /** Na transferência, a conta de onde o dinheiro saiu. */
  conta: ContaResumida;
  /** Só na transferência: a conta que recebeu o dinheiro. */
  contaDestino: ContaResumida | null;
  /**
   * A data é anterior ao saldo inicial da conta (na transferência, de pelo menos uma das duas):
   * a transação existe, mas não entra no saldo.
   */
  foraDoSaldo: boolean;
}

/**
 * O corpo do POST e do PUT (TransacaoRequestDTO). O valor vai como texto ("1234.56").
 * Receita e despesa: categoriaId (null = "Sem categoria") e contaDestinoId null.
 * Transferência: contaDestinoId obrigatório e categoriaId null.
 */
export interface DadosDaTransacao {
  descricao: string;
  valor: string;
  data: string;
  tipo: TipoTransacao;
  categoriaId: number | null;
  contaId: number;
  contaDestinoId: number | null;
}

/** Os filtros do GET /api/transacoes (item 12). Os ausentes não vão na URL. */
export interface FiltroDeTransacoes {
  /** AAAA-MM */
  mes?: string;
  /** AAAA-MM-DD, inclusive */
  ate?: string;
  contaId?: number;
  categoriaId?: number;
}

const URL = '/api/transacoes';

@Injectable({ providedIn: 'root' })
export class TransacoesService {
  private readonly http = inject(HttpClient);

  /** A API devolve em ordem: data mais recente primeiro e, no mesmo dia, a mais nova primeiro. */
  listar(filtro: FiltroDeTransacoes): Observable<Transacao[]> {
    let params = new HttpParams();
    for (const [nome, valor] of Object.entries(filtro)) {
      if (valor !== undefined) {
        params = params.set(nome, String(valor));
      }
    }
    return this.http.get<Transacao[]>(URL, { params });
  }

  buscar(id: number): Observable<Transacao> {
    return this.http.get<Transacao>(`${URL}/${id}`);
  }

  criar(dados: DadosDaTransacao): Observable<Transacao> {
    return this.http.post<Transacao>(URL, dados);
  }

  atualizar(id: number, dados: DadosDaTransacao): Observable<Transacao> {
    return this.http.put<Transacao>(`${URL}/${id}`, dados);
  }

  excluir(id: number): Observable<void> {
    return this.http.delete<void>(`${URL}/${id}`);
  }
}
