import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AvisosService } from './avisos.service';

describe('AvisosService', () => {
  it('abre o snackbar com o texto e o botão Fechar', () => {
    const abrir = vi.fn();
    TestBed.configureTestingModule({
      providers: [{ provide: MatSnackBar, useValue: { open: abrir } }],
    });

    TestBed.inject(AvisosService).erro('Erro no servidor.');

    expect(abrir).toHaveBeenCalledWith('Erro no servidor.', 'Fechar', { duration: 8000 });
  });
});
