import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/** Uma categoria como a API devolve (CategoriaResponseDTO). */
export interface Categoria {
  id: number;
  nome: string;
  arquivada: boolean;
  /** true só na "Sem categoria" (não pode ser renomeada, arquivada nem excluída). */
  semCategoria: boolean;
}

const URL = '/api/categorias';

@Injectable({ providedIn: 'root' })
export class CategoriasService {
  private readonly http = inject(HttpClient);

  /** Sem o parâmetro, a API devolve só as ativas. */
  listar(incluirArquivadas: boolean): Observable<Categoria[]> {
    return this.http.get<Categoria[]>(URL, {
      params: incluirArquivadas ? { incluirArquivadas: 'true' } : {},
    });
  }

  criar(nome: string): Observable<Categoria> {
    return this.http.post<Categoria>(URL, { nome });
  }

  renomear(id: number, nome: string): Observable<Categoria> {
    return this.http.put<Categoria>(`${URL}/${id}`, { nome });
  }

  arquivar(id: number): Observable<Categoria> {
    return this.http.patch<Categoria>(`${URL}/${id}/arquivar`, null);
  }

  desarquivar(id: number): Observable<Categoria> {
    return this.http.patch<Categoria>(`${URL}/${id}/desarquivar`, null);
  }

  excluir(id: number): Observable<void> {
    return this.http.delete<void>(`${URL}/${id}`);
  }
}
