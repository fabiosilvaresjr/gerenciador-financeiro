import { DATE_PIPE_DEFAULT_OPTIONS, registerLocaleData } from '@angular/common';
import localePt from '@angular/common/locales/pt';
import {
  DEFAULT_CURRENCY_CODE,
  EnvironmentProviders,
  LOCALE_ID,
  makeEnvironmentProviders,
} from '@angular/core';

/**
 * Formatação brasileira para o app inteiro.
 *
 * - registerLocaleData: carrega as regras do pt-BR (vírgula decimal, ponto de milhar, nomes dos
 *   meses). Sem isso, o Angular só conhece o en-US e os pipes dão erro com LOCALE_ID = 'pt-BR'.
 * - LOCALE_ID: os pipes (currency, date, number) passam a usar o pt-BR.
 * - DEFAULT_CURRENCY_CODE: o pipe currency usa o real sem precisar dizer 'BRL' em cada tela.
 * - DATE_PIPE_DEFAULT_OPTIONS: o pipe date, sem formato, mostra dd/MM/aaaa ('shortDate'); o
 *   padrão do Angular seria o "médio" ("15 de jun. de 2026").
 *
 * Resultado: {{ 1234.56 | currency }} → "R$ 1.234,56" e {{ '2026-06-15' | date }} → "15/06/2026".
 */
export function provideLocalePtBr(): EnvironmentProviders {
  registerLocaleData(localePt, 'pt-BR');
  return makeEnvironmentProviders([
    { provide: LOCALE_ID, useValue: 'pt-BR' },
    { provide: DEFAULT_CURRENCY_CODE, useValue: 'BRL' },
    { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { dateFormat: 'shortDate' } },
  ]);
}
