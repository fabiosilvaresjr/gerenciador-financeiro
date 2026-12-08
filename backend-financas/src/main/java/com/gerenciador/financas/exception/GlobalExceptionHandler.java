package com.gerenciador.financas.exception;

import jakarta.persistence.EntityNotFoundException;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.JacksonException;
import tools.jackson.core.exc.InputCoercionException;
import tools.jackson.databind.exc.MismatchedInputException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Tratamento de erros único para todos os controllers.
 *
 * Toda resposta de erro tem o mesmo corpo JSON do AuthEntryPointJwt:
 * { "timestamp", "status", "error", "message", "path" }
 * (os 400 de dados inválidos têm, além disso, a lista "campos").
 *
 * Regra de ouro: a mensagem da exceção só vai para o corpo quando fomos NÓS que a escrevemos para o
 * usuário (404 dos services, 409 de regra de negócio). Mensagens de bibliotecas (Jackson, banco,
 * Spring) podem trazer nomes de classes, de tabelas e de restrições: essas ficam só no log.
 *
 * Limites conhecidos (não passam por aqui, porque acontecem antes de chegar a um controller):
 * - o 401 de token ausente/inválido é respondido pelo AuthEntryPointJwt (também no nosso formato);
 * - um erro dentro de um filtro cai na página de erro padrão do Spring Boot (outro formato);
 * - 403: o único hoje é o do cabeçalho X-Financas ausente em /api/auth/refresh e /logout, lançado
 *   pelo AuthController como ResponseStatusException (passa por aqui, no nosso formato). O Spring
 *   Security não devolve 403 (só existem regras "público" e "logado", sem papéis). Quando houver
 *   rotas por papel (ex.: ADMIN) ou @PreAuthorize, configurar um AccessDeniedHandler no
 *   SecurityConfig com este mesmo corpo.
 */
@RestControllerAdvice
@Slf4j
public class GlobalExceptionHandler {

    // 404: recurso não existe (lançado pelos services com findById(...).orElseThrow)
    @ExceptionHandler(EntityNotFoundException.class)
    public ResponseEntity<Map<String, Object>> naoEncontrado(EntityNotFoundException e, HttpServletRequest request) {
        return resposta(HttpStatus.NOT_FOUND, e.getMessage(), request);
    }

    // 400: falha do @Valid no corpo da requisição; devolve um item por campo inválido
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, Object>> dadosInvalidos(MethodArgumentNotValidException e, HttpServletRequest request) {
        List<Map<String, String>> campos = e.getBindingResult().getFieldErrors().stream()
                .map(erro -> campo(erro.getField(), erro.getDefaultMessage()))
                .toList();
        return respostaComCampos("Dados inválidos", campos, request);
    }

    // 400: o corpo nem chegou a virar um objeto Java: JSON malformado, corpo ausente ou um valor que não
    // cabe no tipo do campo (ex.: "tipo": "XPTO", "data": "2026-02-30", "valor": "abc").
    // Quando o Jackson diz qual campo falhou, ele vai na lista "campos", como no 400 de validação.
    // A mensagem do Jackson NÃO vai para o corpo: ela cita classes internas (com.gerenciador...).
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, Object>> corpoIlegivel(HttpMessageNotReadableException e, HttpServletRequest request) {
        if (e.getCause() instanceof JacksonException erroDoJackson) {
            String nomeDoCampo = nomeDoCampo(erroDoJackson);
            if (nomeDoCampo != null) {
                List<Map<String, String>> campos = List.of(campo(nomeDoCampo, mensagemDoCampo(erroDoJackson)));
                return respostaComCampos("Dados inválidos", campos, request);
            }
        }
        return resposta(HttpStatus.BAD_REQUEST, "Corpo da requisição ausente ou com JSON inválido.", request);
    }

    // 400: um parâmetro da URL não pôde ser convertido para o tipo esperado (ex.: ?mes=2026-13,
    // ?categoriaId=abc ou /api/transacoes/abc). Só o nome do parâmetro e o formato esperado vão na mensagem.
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<Map<String, Object>> parametroInvalido(MethodArgumentTypeMismatchException e,
            HttpServletRequest request) {
        String mensagem = "Valor inválido para o parâmetro '" + e.getName() + "'" + formatoEsperado(e.getRequiredType());
        return resposta(HttpStatus.BAD_REQUEST, mensagem, request);
    }

    // 401: username ou senha errados no login (o AuthenticationManager lança AuthenticationException)
    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<Map<String, Object>> credenciaisInvalidas(AuthenticationException e, HttpServletRequest request) {
        log.warn("Falha de autenticação em {}: {}", request.getRequestURI(), e.getMessage());
        return resposta(HttpStatus.UNAUTHORIZED, "Username ou senha inválidos", request);
    }

    // Status escolhido pelo próprio service (ex.: 409 para username/email em uso
    // ou para categoria com transações). Usa o status e a mensagem da exceção.
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> erroDeStatus(ResponseStatusException e, HttpServletRequest request) {
        HttpStatus status = HttpStatus.valueOf(e.getStatusCode().value());
        return resposta(status, e.getReason(), request);
    }

    // 409: o banco recusou a operação por uma restrição (UNIQUE, FK...). Os services já checam antes
    // (username em uso, categoria com transações), então isto só acontece numa corrida entre duas
    // requisições ao mesmo tempo. O nome da restrição vai só para o log.
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, Object>> conflitoNoBanco(DataIntegrityViolationException e, HttpServletRequest request) {
        log.warn("Restrição do banco recusou {} {}: {}", request.getMethod(), request.getRequestURI(),
                e.getMostSpecificCause().getMessage());
        return resposta(HttpStatus.CONFLICT,
                "A operação conflita com dados existentes. Atualize os dados e tente de novo.", request);
    }

    /**
     * Qualquer outra exceção.
     *
     * - As exceções do próprio Spring MVC (rota inexistente, método errado, Content-Type errado,
     *   parâmetro obrigatório ausente...) implementam a interface ErrorResponse e já sabem o seu status
     *   (404, 405, 415, 400...). Essas mantêm o status, com uma mensagem em português. Sem esta
     *   checagem, uma simples rota inexistente viraria 500.
     * - O resto é um erro nosso, inesperado: 500 com mensagem genérica, e o stack trace no log.
     */
    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> erroInesperado(Exception e, HttpServletRequest request) {
        if (e instanceof ErrorResponse erroDoSpring) {
            HttpStatus status = HttpStatus.resolve(erroDoSpring.getStatusCode().value());
            if (status != null && status.is4xxClientError()) {
                return resposta(status, mensagemDoErroDoSpring(e, status), request);
            }
        }
        log.error("Erro inesperado em {} {}", request.getMethod(), request.getRequestURI(), e);
        return resposta(HttpStatus.INTERNAL_SERVER_ERROR, "Erro interno. Tente novamente mais tarde.", request);
    }

    // ---------- auxiliares ----------

    private String mensagemDoErroDoSpring(Exception e, HttpStatus status) {
        if (e instanceof MissingServletRequestParameterException faltando) {
            // Só o nome do parâmetro (o mesmo da URL); o tipo Java dele fica de fora.
            return "Parâmetro obrigatório ausente: '" + faltando.getParameterName() + "'.";
        }
        return switch (status) {
            case NOT_FOUND -> "Recurso não encontrado.";
            case METHOD_NOT_ALLOWED -> "Método HTTP não permitido neste caminho.";
            case UNSUPPORTED_MEDIA_TYPE -> "Content-Type não suportado. Use application/json.";
            // O 406 (cliente que só aceita, por exemplo, XML) não tem mensagem: nem este corpo JSON pode ser
            // enviado a ele, então o Spring responde 406 sem corpo.
            default -> "Requisição inválida.";
        };
    }

    // O campo é o último nome do caminho que o Jackson registrou (ex.: "tipo"); null se ele não souber.
    private String nomeDoCampo(JacksonException erro) {
        String nome = null;
        for (JacksonException.Reference parte : erro.getPath()) {
            if (parte.getPropertyName() != null) {
                nome = parte.getPropertyName();
            }
        }
        return nome;
    }

    private String mensagemDoCampo(JacksonException erro) {
        if (erro instanceof InputCoercionException) {
            return "Número fora do limite permitido.";
        }
        Class<?> tipo = erro instanceof MismatchedInputException semEncaixe ? semEncaixe.getTargetType() : null;
        if (tipo != null && tipo.isEnum()) {
            String aceitos = Arrays.stream(tipo.getEnumConstants()).map(Object::toString).collect(Collectors.joining(", "));
            return "Valor inválido. Aceitos: " + aceitos + ".";
        }
        if (tipo == LocalDate.class) {
            return "Data inválida. Use o formato AAAA-MM-DD (ex.: 2026-12-31).";
        }
        if (tipo != null && Number.class.isAssignableFrom(tipo)) {
            return "Número inválido.";
        }
        return "Valor em formato inválido.";
    }

    private String formatoEsperado(Class<?> tipo) {
        if (tipo == YearMonth.class) {
            return " (use o formato AAAA-MM, ex.: 2026-12).";
        }
        if (tipo == LocalDate.class) {
            return " (use o formato AAAA-MM-DD, ex.: 2026-12-31).";
        }
        if (tipo == Long.class || tipo == long.class) {
            return " (use um número inteiro).";
        }
        return ".";
    }

    private Map<String, String> campo(String nome, String mensagem) {
        Map<String, String> campo = new LinkedHashMap<>();
        campo.put("campo", nome);
        campo.put("mensagem", mensagem);
        return campo;
    }

    private ResponseEntity<Map<String, Object>> respostaComCampos(String mensagem, List<Map<String, String>> campos,
            HttpServletRequest request) {
        ResponseEntity<Map<String, Object>> resposta = resposta(HttpStatus.BAD_REQUEST, mensagem, request);
        resposta.getBody().put("campos", campos);
        return resposta;
    }

    // Monta o corpo padrão de erro
    private ResponseEntity<Map<String, Object>> resposta(HttpStatus status, String mensagem, HttpServletRequest request) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("timestamp", Instant.now().toString());
        body.put("status", status.value());
        body.put("error", status.getReasonPhrase());
        body.put("message", mensagem);
        body.put("path", request.getRequestURI());
        return ResponseEntity.status(status).body(body);
    }
}
