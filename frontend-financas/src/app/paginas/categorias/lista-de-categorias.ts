import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { finalize } from 'rxjs';
import { confirmar } from '../../compartilhado/dialogo-de-confirmacao';
import { compararNomes } from '../../compartilhado/ordenacao';
import { AvisosService } from '../../core/erros/avisos.service';
import { ErroApi } from '../../core/erros/erro-api';
import { Categoria, CategoriasService } from '../../dados/categorias';
import { DialogoDeCategoria, ResultadoDoDialogo } from './dialogo-de-categoria';

export const EXPLICACAO_ARQUIVAR =
  'Arquivada, ela continua nas transações antigas, mas some das escolhas de transações novas. ' +
  'Dá para desarquivar quando quiser.';
export const EXPLICACAO_JA_ARQUIVADA =
  'Ela já está arquivada: continua nas transações antigas e não aparece nas escolhas de ' +
  'transações novas.';

@Component({
  selector: 'app-lista-de-categorias',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
    MatSlideToggleModule,
  ],
  templateUrl: './lista-de-categorias.html',
  styleUrl: './lista-de-categorias.scss',
})
export class ListaDeCategorias implements OnInit {
  private readonly categoriasService = inject(CategoriasService);
  private readonly dialogo = inject(MatDialog);
  private readonly avisos = inject(AvisosService);

  private readonly categorias = signal<Categoria[]>([]);
  protected readonly mostrarArquivadas = signal(false);
  protected readonly carregando = signal(true);
  protected readonly falhou = signal(false);
  // Categorias com uma ação em andamento (arquivar, desarquivar, excluir): as ações dela ficam
  // desabilitadas, e um segundo toque não manda outra requisição.
  private readonly ocupadas = signal<ReadonlySet<number>>(new Set());

  // A API não ordena. Ordem alfabética em português, com a "Sem categoria" por último.
  protected readonly categoriasEmOrdem = computed(() =>
    [...this.categorias()].sort(
      (a, b) => Number(a.semCategoria) - Number(b.semCategoria) || compararNomes(a.nome, b.nome),
    ),
  );

  ngOnInit(): void {
    this.carregar();
  }

  protected carregar(): void {
    this.carregando.set(true);
    this.falhou.set(false);
    this.categoriasService.listar(this.mostrarArquivadas()).subscribe({
      next: (categorias) => {
        this.categorias.set(categorias);
        this.carregando.set(false);
      },
      error: () => {
        this.falhou.set(true);
        this.carregando.set(false);
      },
    });
  }

  protected alternarArquivadas(mostrar: boolean): void {
    this.mostrarArquivadas.set(mostrar);
    this.carregar();
  }

  protected nova(): void {
    this.abrirDialogo(null);
  }

  protected renomear(categoria: Categoria): void {
    this.abrirDialogo(categoria);
  }

  private abrirDialogo(categoria: Categoria | null): void {
    this.dialogo
      .open<DialogoDeCategoria, Categoria | null, ResultadoDoDialogo>(DialogoDeCategoria, {
        data: categoria,
        width: '440px',
        maxWidth: 'calc(100vw - 32px)',
      })
      .afterClosed()
      .subscribe((resultado) => {
        if (resultado === 'nao-existe') {
          this.avisos.info('Esta categoria já não existia.');
          this.carregar();
        } else if (resultado) {
          this.substituir(resultado);
          this.avisos.info('Categoria salva');
        }
      });
  }

  protected ocupada(id: number): boolean {
    return this.ocupadas().has(id);
  }

  protected arquivar(categoria: Categoria): void {
    if (this.ocupada(categoria.id)) {
      return;
    }
    this.marcar(categoria.id, true);
    this.categoriasService
      .arquivar(categoria.id)
      .pipe(finalize(() => this.marcar(categoria.id, false)))
      .subscribe({
        next: (arquivada) => {
          if (this.mostrarArquivadas()) {
            this.substituir(arquivada);
          } else {
            this.remover(categoria.id);
          }
          this.avisos.info('Categoria arquivada');
        },
        error: (erro: unknown) => this.tratarErro(erro),
      });
  }

  protected desarquivar(categoria: Categoria): void {
    if (this.ocupada(categoria.id)) {
      return;
    }
    this.marcar(categoria.id, true);
    this.categoriasService
      .desarquivar(categoria.id)
      .pipe(finalize(() => this.marcar(categoria.id, false)))
      .subscribe({
        next: (ativa) => {
          this.substituir(ativa);
          this.avisos.info('Categoria desarquivada');
        },
        error: (erro: unknown) => this.tratarErro(erro),
      });
  }

  protected excluir(categoria: Categoria): void {
    if (this.ocupada(categoria.id)) {
      return;
    }
    this.marcar(categoria.id, true);
    confirmar(this.dialogo, {
      titulo: 'Excluir categoria',
      mensagem: `Excluir a categoria "${categoria.nome}"?`,
      confirmar: 'Excluir',
      cancelar: 'Cancelar',
    }).subscribe((confirmou) => {
      if (!confirmou) {
        this.marcar(categoria.id, false);
        return;
      }
      this.categoriasService
        .excluir(categoria.id)
        .pipe(finalize(() => this.marcar(categoria.id, false)))
        .subscribe({
          next: () => {
            this.remover(categoria.id);
            this.avisos.info('Categoria excluída');
          },
          error: (erro: unknown) => {
            if (erro instanceof ErroApi && erro.status === 409) {
              this.oferecerArquivar(categoria, erro);
            } else {
              this.tratarErro(erro);
            }
          },
        });
    });
  }

  private marcar(id: number, ocupada: boolean): void {
    this.ocupadas.update((atuais) => {
      const novas = new Set(atuais);
      if (ocupada) {
        novas.add(id);
      } else {
        novas.delete(id);
      }
      return novas;
    });
  }

  /** 409 ao excluir: a categoria tem transações. Em vez de excluir, dá para arquivar. */
  private oferecerArquivar(categoria: Categoria, erro: ErroApi): void {
    const podeArquivar = !categoria.arquivada && !categoria.semCategoria;
    confirmar(this.dialogo, {
      titulo: 'Não dá para excluir',
      mensagem: erro.mensagem,
      explicacao: podeArquivar ? EXPLICACAO_ARQUIVAR : EXPLICACAO_JA_ARQUIVADA,
      confirmar: podeArquivar ? 'Arquivar' : undefined,
      cancelar: podeArquivar ? 'Cancelar' : 'Entendi',
    }).subscribe((arquivar) => {
      if (arquivar) {
        this.arquivar(categoria);
      }
    });
  }

  private tratarErro(erro: unknown): void {
    if (!(erro instanceof ErroApi) || erro.falhaDoServidor) {
      return; // sem conexão ou 5xx: o aviso geral já apareceu
    }
    if (erro.status === 404) {
      this.avisos.info('Esta categoria já não existia.');
      this.carregar();
    } else {
      this.avisos.erro(erro.mensagem);
    }
  }

  private substituir(categoria: Categoria): void {
    this.categorias.update((lista) =>
      lista.some((c) => c.id === categoria.id)
        ? lista.map((c) => (c.id === categoria.id ? categoria : c))
        : [...lista, categoria],
    );
  }

  private remover(id: number): void {
    this.categorias.update((lista) => lista.filter((c) => c.id !== id));
  }
}
