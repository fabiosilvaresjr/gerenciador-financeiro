import { FormGroup } from '@angular/forms';
import { ErroApi } from './erro-api';

/**
 * Leva um erro da API para o formulário.
 *
 * Cada item de "campos" vai para o campo de mesmo nome (os nomes dos campos do formulário são os
 * mesmos dos DTOs da API: username, email, valor, contaId...), como o erro "api". O Angular tira
 * esse erro sozinho quando o usuário muda o valor do campo.
 *
 * Devolve a mensagem para o topo do formulário:
 * - erro sem campos (ex.: 409 "username já em uso", 401 "senha errada") → a mensagem da API;
 * - campos que o formulário não tem → as mensagens deles;
 * - todos os campos aplicados → null (as mensagens já estão embaixo de cada campo);
 * - sem conexão ou 5xx → null (o aviso geral já apareceu; ver errosInterceptor).
 */
export function aplicarErros(formulario: FormGroup, erro: ErroApi): string | null {
  if (erro.falhaDoServidor) {
    return null;
  }
  if (erro.campos.length === 0) {
    return erro.mensagem;
  }
  const semCampoNoFormulario: string[] = [];
  for (const { campo, mensagem } of erro.campos) {
    const controle = formulario.get(campo);
    if (controle) {
      controle.setErrors({ ...controle.errors, api: mensagem });
      controle.markAsTouched();
    } else {
      semCampoNoFormulario.push(mensagem);
    }
  }
  return semCampoNoFormulario.length > 0 ? semCampoNoFormulario.join(' ') : null;
}
