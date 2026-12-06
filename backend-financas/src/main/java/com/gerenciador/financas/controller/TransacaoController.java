package com.gerenciador.financas.controller;

import com.gerenciador.financas.dto.FiltroTransacao;
import com.gerenciador.financas.dto.TransacaoRequestDTO;
import com.gerenciador.financas.dto.TransacaoResponseDTO;
import com.gerenciador.financas.service.TransacaoService;
import jakarta.validation.Valid;
import com.gerenciador.financas.security.services.UserDetailsImpl;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

// @AuthenticationPrincipal entrega o usuário que o AuthTokenFilter colocou no contexto de segurança
// a partir do token. O service usa o ID dele para trabalhar só com os dados desse usuário.
@RestController
@RequestMapping("/api/transacoes")
@RequiredArgsConstructor
public class TransacaoController {

    private final TransacaoService transacaoService;

    /**
     * GET /api/transacoes, com filtros opcionais na URL, por exemplo:
     * ?mes=2026-12, ?de=2026-12-01&ate=2026-12-15, ?categoriaId=3, ?contaId=2 (podem ser combinados).
     * Sem filtro, lista todas as transações do usuário.
     *
     * @DateTimeFormat diz o formato do texto da URL: AAAA-MM para o mês e AAAA-MM-DD (ISO) para as
     * datas. Um valor fora do formato (ex.: mes=2026-13) vira 400 no GlobalExceptionHandler.
     */
    @GetMapping
    public ResponseEntity<List<TransacaoResponseDTO>> listar(
            @RequestParam(required = false) @DateTimeFormat(pattern = "yyyy-MM") YearMonth mes,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate de,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate ate,
            @RequestParam(required = false) Long categoriaId,
            @RequestParam(required = false) Long contaId,
            @AuthenticationPrincipal UserDetailsImpl usuario) {
        FiltroTransacao filtro = new FiltroTransacao(mes, de, ate, categoriaId, contaId);
        return ResponseEntity.ok(transacaoService.listar(usuario.getId(), filtro));
    }

    @GetMapping("/{id}")
    public ResponseEntity<TransacaoResponseDTO> buscarPorId(@PathVariable Long id,
            @AuthenticationPrincipal UserDetailsImpl usuario) {
        return ResponseEntity.ok(transacaoService.buscarPorId(id, usuario.getId()));
    }

    @PostMapping
    public ResponseEntity<TransacaoResponseDTO> criar(@RequestBody @Valid TransacaoRequestDTO dto,
            @AuthenticationPrincipal UserDetailsImpl usuario) {
        TransacaoResponseDTO novaTransacao = transacaoService.criar(dto, usuario.getId());
        return ResponseEntity.status(HttpStatus.CREATED).body(novaTransacao);
    }

    @PutMapping("/{id}")
    public ResponseEntity<TransacaoResponseDTO> atualizar(@PathVariable Long id, @RequestBody @Valid TransacaoRequestDTO dto,
            @AuthenticationPrincipal UserDetailsImpl usuario) {
        TransacaoResponseDTO transacaoAtualizada = transacaoService.atualizar(id, dto, usuario.getId());
        return ResponseEntity.ok(transacaoAtualizada);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deletar(@PathVariable Long id,
            @AuthenticationPrincipal UserDetailsImpl usuario) {
        transacaoService.deletar(id, usuario.getId());
        return ResponseEntity.noContent().build();
    }
}
