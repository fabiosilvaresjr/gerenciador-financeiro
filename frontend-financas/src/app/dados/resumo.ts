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
  despesasPorCategoria: { categoria: { id: number; nome: string }; total: number }[];
  /** Saldo de HOJE (não do fim do mês): fica para o dashboard (item 15). */
  saldoAtual: number;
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
