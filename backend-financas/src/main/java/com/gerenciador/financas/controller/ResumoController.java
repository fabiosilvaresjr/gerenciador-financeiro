package com.gerenciador.financas.controller;

import com.gerenciador.financas.dto.ResumoMensalResponseDTO;
import com.gerenciador.financas.security.services.UserDetailsImpl;
import com.gerenciador.financas.service.ResumoService;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.YearMonth;

/**
 * GET /api/resumo?mes=2026-06&contaId=2 (os dois opcionais).
 * Sem mes, resume o mês atual (fuso de Brasília). Com contaId, a resposta inteira é só dessa conta.
 */
@RestController
@RequestMapping("/api/resumo")
@RequiredArgsConstructor
public class ResumoController {

    private final ResumoService resumoService;

    @GetMapping
    public ResponseEntity<ResumoMensalResponseDTO> resumir(
            @RequestParam(required = false) @DateTimeFormat(pattern = "yyyy-MM") YearMonth mes,
            @RequestParam(required = false) Long contaId,
            @AuthenticationPrincipal UserDetailsImpl usuario) {
        return ResponseEntity.ok(resumoService.resumir(usuario.getId(), mes, contaId));
    }
}
