import { inject } from '@angular/core';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';

// Os poucos ícones do app, desenhados em SVG aqui mesmo (Material Icons, licença Apache 2.0).
// Assim o app não baixa uma fonte de ícones inteira nem depende da internet (Google Fonts).
const ICONES: Record<string, string> = {
  menu: 'M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z',
  inicio: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  sair: 'M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z',
  contas:
    'M21 18v1c0 1.1-.9 2-2 2H5c-1.11 0-2-.9-2-2V5c0-1.1.89-2 2-2h14c1.1 0 2 .9 2 2v1h-9c-1.11 0-2 .9-2 2v8c0 1.1.89 2 2 2h9zm-9-2h10V8H12v8zm4-2.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z',
  categorias:
    'M17.63 5.84C17.27 5.33 16.67 5 16 5L5 5.01C3.9 5.01 3 5.9 3 7v10c0 1.1.9 1.99 2 1.99L16 19c.67 0 1.27-.33 1.63-.84L22 12l-4.37-6.16z',
  transacoes:
    'M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z',
  adicionar: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  anterior: 'M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z',
  proximo: 'M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
  mais: 'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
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
