import { inject } from '@angular/core';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';

// Os poucos ícones do app, desenhados em SVG aqui mesmo (Material Icons, licença Apache 2.0).
// Assim o app não baixa uma fonte de ícones inteira nem depende da internet (Google Fonts).
const ICONES: Record<string, string> = {
  menu: 'M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z',
  inicio: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  sair: 'M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z',
};

/** Registra os ícones para uso com <mat-icon svgIcon="nome" />. */
export function registrarIcones(): void {
  const registro = inject(MatIconRegistry);
  const sanitizer = inject(DomSanitizer);
  for (const [nome, desenho] of Object.entries(ICONES)) {
    // Texto fixo deste arquivo (não vem do usuário nem da API), então é seguro.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${desenho}"/></svg>`;
    registro.addSvgIconLiteral(nome, sanitizer.bypassSecurityTrustHtml(svg));
  }
}
