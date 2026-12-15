package com.gerenciador.financas.dto.validacao;

import com.gerenciador.financas.security.RegraDaSenha;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

public class CabeNoBcryptValidator implements ConstraintValidator<CabeNoBcrypt, String> {

    @Override
    public boolean isValid(String senha, ConstraintValidatorContext contexto) {
        // Senha ausente é com o @NotBlank.
        return senha == null || RegraDaSenha.cabeNoBcrypt(senha);
    }
}
