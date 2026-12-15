import { FormControl } from '@angular/forms';
import { senhaCabeNoBcrypt } from './senha';

describe('senhaCabeNoBcrypt', () => {
  const erro = (senha: string) => senhaCabeNoBcrypt(new FormControl(senha, { nonNullable: true }));

  it('conta bytes em UTF-8, não caracteres (os mesmos casos da API)', () => {
    expect(erro('a'.repeat(72))).toBeNull();
    expect(erro('ç'.repeat(36))).toBeNull(); // 72 bytes
    expect(erro('😀'.repeat(18))).toBeNull(); // 72 bytes
    expect(erro('a'.repeat(73))).toEqual({ maximoDeBytes: { maximo: 72, atual: 73 } });
    expect(erro('ç'.repeat(37))).toEqual({ maximoDeBytes: { maximo: 72, atual: 74 } }); // 37 caracteres
    expect(erro('😀'.repeat(19))).toEqual({ maximoDeBytes: { maximo: 72, atual: 76 } });
  });

  it('vazio fica com o required', () => {
    expect(erro('')).toBeNull();
  });
});
