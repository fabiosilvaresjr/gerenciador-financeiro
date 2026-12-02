package com.gerenciador.financas.controller;

import com.gerenciador.financas.dto.ContaRequestDTO;
import com.gerenciador.financas.dto.ContaResponseDTO;
import com.gerenciador.financas.security.services.UserDetailsImpl;
import com.gerenciador.financas.service.ContaService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

// Mesmo formato do CategoriaController: o usuário vem do token (@AuthenticationPrincipal).
@RestController
@RequestMapping("/api/contas")
@RequiredArgsConstructor
public class ContaController {

    private final ContaService contaService;

    @GetMapping
    public ResponseEntity<List<ContaResponseDTO>> listar(@AuthenticationPrincipal UserDetailsImpl usuario) {
        return ResponseEntity.ok(contaService.listar(usuario.getId()));
    }

    @GetMapping("/{id}")
    public ResponseEntity<ContaResponseDTO> buscarPorId(@PathVariable Long id,
            @AuthenticationPrincipal UserDetailsImpl usuario) {
        return ResponseEntity.ok(contaService.buscarPorId(id, usuario.getId()));
    }

    @PostMapping
    public ResponseEntity<ContaResponseDTO> criar(@RequestBody @Valid ContaRequestDTO dto,
            @AuthenticationPrincipal UserDetailsImpl usuario) {
        return ResponseEntity.status(HttpStatus.CREATED).body(contaService.criar(dto, usuario.getId()));
    }

    @PutMapping("/{id}")
    public ResponseEntity<ContaResponseDTO> atualizar(@PathVariable Long id, @RequestBody @Valid ContaRequestDTO dto,
            @AuthenticationPrincipal UserDetailsImpl usuario) {
        return ResponseEntity.ok(contaService.atualizar(id, dto, usuario.getId()));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deletar(@PathVariable Long id,
            @AuthenticationPrincipal UserDetailsImpl usuario) {
        contaService.deletar(id, usuario.getId());
        return ResponseEntity.noContent().build();
    }
}
