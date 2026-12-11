import { CHAVE_CONTA_PADRAO, guardarContaPadrao, lerContaPadrao } from './conta-padrao';

describe('conta padrão (localStorage)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('guarda só o id da conta, e o lê de volta', () => {
    guardarContaPadrao(7);
    expect(localStorage.getItem(CHAVE_CONTA_PADRAO)).toBe('7');
    expect(localStorage.length).toBe(1);
    expect(lerContaPadrao()).toBe(7);
  });

  it('nada guardado, ou lixo no lugar: null', () => {
    expect(lerContaPadrao()).toBeNull();
    localStorage.setItem(CHAVE_CONTA_PADRAO, 'abc');
    expect(lerContaPadrao()).toBeNull();
    localStorage.setItem(CHAVE_CONTA_PADRAO, '-3');
    expect(lerContaPadrao()).toBeNull();
  });

  it('storage bloqueado (navegação privada, cheio): não lembra, sem erro', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('bloqueado', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cheio', 'QuotaExceededError');
    });
    expect(() => guardarContaPadrao(7)).not.toThrow();
    expect(lerContaPadrao()).toBeNull();
  });
});
