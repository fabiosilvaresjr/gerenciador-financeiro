package com.gerenciador.financas;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Rota que só existe nos testes (está em src/test, então não vai para o jar da aplicação).
 *
 * Nenhuma rota de verdade tem hoje um parâmetro obrigatório na URL (os filtros são todos opcionais),
 * mas o GlobalExceptionHandler precisa responder bem quando um faltar. Esta rota exige ?nome= para o
 * ErrosPadronizadosIntegracaoTest provocar esse erro. Como está no mesmo pacote da aplicação, o Spring
 * a encontra sozinho ao subir o contexto dos testes, sem criar um contexto novo.
 */
@RestController
public class RotaDeTesteController {

    @GetMapping("/api/teste-de-erros/parametro-obrigatorio")
    public String exigeParametro(@RequestParam String nome) {
        return nome;
    }
}
