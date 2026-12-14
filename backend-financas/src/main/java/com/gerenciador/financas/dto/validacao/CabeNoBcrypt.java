package com.gerenciador.financas.dto.validacao;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * A senha cabe nos 72 bytes (UTF-8) do BCrypt (ver RegraDaSenha). O @Size conta caracteres: sozinho,
 * deixaria passar 37 "ç" (74 bytes), e o encode recusaria a senha com um 500.
 */
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = CabeNoBcryptValidator.class)
public @interface CabeNoBcrypt {

    String message() default "A senha deve ter no máximo 72 bytes: até 72 caracteres sem acento (letras com acento contam como 2)";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
