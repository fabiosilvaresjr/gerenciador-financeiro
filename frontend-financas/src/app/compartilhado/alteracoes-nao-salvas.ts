import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { ComAlteracoesNaoSalvas } from './alteracoes-nao-salvas.guard';
import { confirmar } from './dialogo-de-confirmacao';

/** O diálogo do alteracoesNaoSalvasGuard: true se a pessoa escolheu descartar. */
export function confirmarDescarte(dialogo: MatDialog): Observable<boolean> {
  return confirmar(dialogo, {
    titulo: 'Descartar as alterações?',
    mensagem: 'O que você digitou neste formulário ainda não foi salvo.',
    confirmar: 'Descartar',
    cancelar: 'Continuar editando',
  });
}

/**
 * Para o (window:beforeunload) das telas: ao fechar a aba ou recarregar a página com alterações
 * não salvas, o navegador mostra o aviso dele (o texto não pode ser mudado).
 */
export function avisarAoFecharAPagina(
  evento: BeforeUnloadEvent,
  tela: ComAlteracoesNaoSalvas,
): void {
  if (tela.temAlteracoesNaoSalvas()) {
    evento.preventDefault();
  }
}
