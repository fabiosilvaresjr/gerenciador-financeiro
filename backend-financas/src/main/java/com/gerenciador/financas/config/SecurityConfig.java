package com.gerenciador.financas.config;

import com.gerenciador.financas.security.RegraDaSenha;
import com.gerenciador.financas.security.jwt.AuthEntryPointJwt;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@EnableWebSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final AuthTokenFilter authTokenFilter;
    private final AuthEntryPointJwt authEntryPointJwt;

    /** Rotas do Swagger UI e do OpenAPI (springdoc). Públicas só com o Swagger ligado. */
    static final String[] ROTAS_DO_SWAGGER = {"/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html"};

    // Mesma chave que liga o springdoc (application.properties). Na falta dela, fechado.
    @Value("${financas.swagger.ligado:false}")
    private boolean swaggerLigado;

    @Bean
    public PasswordEncoder passwordEncoder() {
        // O mesmo da ferramenta de redefinir senha (ferramentas.GerarHashDeSenha).
        return RegraDaSenha.codificador();
    }

    // Usa o UserDetailsServiceImpl + PasswordEncoder registrados como beans (DaoAuthenticationProvider)
    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http.csrf(csrf -> csrf.disable()) // Desabilita CSRF pois usaremos JWT
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(ex -> ex.authenticationEntryPoint(authEntryPointJwt))
                .authorizeHttpRequests(auth -> {
                    auth.requestMatchers("/api/auth/**").permitAll() // Login e cadastro públicos
                            .requestMatchers("/error").permitAll() // Permite o corpo de erro do Spring (ex.: 400 de validação)
                            // Healthcheck do contêiner (só "UP"/"DOWN"). Exatamente esta rota: o resto do
                            // /actuator continua exigindo token (e nem está exposto).
                            .requestMatchers("/actuator/health").permitAll();
                    // Swagger (item 19): só no desenvolvimento. Desligado, estas rotas caem na regra de
                    // baixo como qualquer outra (sem token: 401; com token: 404, porque não existem).
                    if (swaggerLigado) {
                        auth.requestMatchers(ROTAS_DO_SWAGGER).permitAll();
                    }
                    auth.anyRequest().authenticated(); // Todas as outras exigem token
                });

        http.addFilterBefore(authTokenFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }
}
