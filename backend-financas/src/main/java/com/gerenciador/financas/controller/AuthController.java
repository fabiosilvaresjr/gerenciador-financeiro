package com.gerenciador.financas.controller;

import com.gerenciador.financas.config.RefreshTokenCookie;
import com.gerenciador.financas.dto.auth.JwtResponseDTO;
import com.gerenciador.financas.dto.auth.LoginRequestDTO;
import com.gerenciador.financas.dto.auth.RegisterRequestDTO;
import com.gerenciador.financas.dto.auth.UsuarioResponseDTO;
import com.gerenciador.financas.service.AuthService;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/**
 * Cadastro, login, renovação do token e saída.
 *
 * O refresh token anda só no cookie HttpOnly (RefreshTokenCookie), nunca no corpo:
 * - login: o access token vai no JSON e o refresh token no Set-Cookie;
 * - refresh e logout: o navegador manda o cookie sozinho (só para /api/auth/...).
 *
 * Refresh e logout exigem também o cabeçalho X-Financas. Uma página de outro lugar até consegue fazer
 * o navegador enviar um POST para cá, mas não consegue acrescentar um cabeçalho próprio (isso exigiria
 * uma permissão de CORS que a API não dá). Reforça o SameSite, que não diferencia portas: outra
 * aplicação no mesmo IP da rede de casa contaria como o "mesmo site". O login não precisa: ele não
 * usa o cookie.
 *
 * {@code @SecurityRequirements} vazio: no Swagger (item 19), estas rotas aparecem sem o cadeado do
 * token (cadastro e login são públicos; refresh e logout usam o cookie). Não muda a segurança de verdade.
 */
@SecurityRequirements
@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    public static final String CABECALHO_OBRIGATORIO = "X-Financas";

    private final AuthService authService;
    private final RefreshTokenCookie refreshTokenCookie;

    @PostMapping("/register")
    public ResponseEntity<UsuarioResponseDTO> registrar(@RequestBody @Valid RegisterRequestDTO dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(authService.registrar(dto));
    }

    @PostMapping("/login")
    public ResponseEntity<JwtResponseDTO> login(@RequestBody @Valid LoginRequestDTO dto) {
        return comCookie(authService.login(dto));
    }

    // Sem corpo: o refresh token vem no cookie. Sem cookie (ou inválido) → 401.
    @PostMapping("/refresh")
    public ResponseEntity<JwtResponseDTO> refresh(
            @CookieValue(name = RefreshTokenCookie.NOME, required = false) String refreshToken,
            @RequestHeader(name = CABECALHO_OBRIGATORIO, required = false) String cabecalho) {
        exigirCabecalho(cabecalho);
        return comCookie(authService.refresh(refreshToken));
    }

    // Sempre 204, mesmo sem cookie ou com um token desconhecido: a resposta não revela nada.
    // O cookie é apagado no navegador em qualquer caso.
    @PostMapping("/logout")
    public ResponseEntity<Void> logout(
            @CookieValue(name = RefreshTokenCookie.NOME, required = false) String refreshToken,
            @RequestHeader(name = CABECALHO_OBRIGATORIO, required = false) String cabecalho) {
        exigirCabecalho(cabecalho);
        authService.logout(refreshToken);
        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, refreshTokenCookie.apagar().toString())
                .build();
    }

    private ResponseEntity<JwtResponseDTO> comCookie(AuthService.Autenticacao autenticacao) {
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, refreshTokenCookie.criar(autenticacao.refreshToken()).toString())
                .body(autenticacao.corpo());
    }

    private void exigirCabecalho(String cabecalho) {
        if (cabecalho == null || cabecalho.isBlank()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Cabeçalho " + CABECALHO_OBRIGATORIO + " obrigatório nesta rota.");
        }
    }
}
