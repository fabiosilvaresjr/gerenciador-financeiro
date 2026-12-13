import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/**
 * O resumo do mês (ResumoMensalResponseDTO). Os totais são calculados pela API: o front só mostra.
 * Transferências ficam fora dos totais e das categorias.
 */
export interface ResumoDoMes {
  /** AAAA-MM */
  mes: string;
  contaId: number | null;
  totalReceitas: number;
  totalDespesas: number;
  /** Receitas − despesas (negativo quando o mês fecha no vermelho). */
  resultado: number;
  /** Só categorias com despesa no mês, da maior para a menor (ordem da API). */
  despesasPorCategoria: DespesaDaCategoria[];
  /** Saldo de HOJE (não do fim do mês escolhido), de todas as contas ou só da do filtro. */
  saldoAtual: number;
}

export interface DespesaDaCategoria {
  categoria: { id: number; nome: string };
  total: number;
  /**
   * A parte desta categoria no totalDespesas, em %, com 1 casa (36.5), calculada pela API. Uma
   * categoria muito pequena pode vir com 0 (e a soma de todas pode dar 99.9 ou 100.1).
   */
  percentual: number;
}

@Injectable({ providedIn: 'root' })
export class ResumoService {
  private readonly http = inject(HttpClient);

  /** Resumo de um mês, de todas as contas ou só de uma. */
  doMes(mes: string, contaId?: number): Observable<ResumoDoMes> {
    let params = new HttpParams().set('mes', mes);
    if (contaId !== undefined) {
      params = params.set('contaId', String(contaId));
    }
    return this.http.get<ResumoDoMes>('/api/resumo', { params });
  }
}
