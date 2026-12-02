package com.gerenciador.financas.repository;

import com.gerenciador.financas.model.Conta;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ContaRepository extends JpaRepository<Conta, Long> {

    List<Conta> findByUsuarioId(Long usuarioId);

    // Busca pelo ID só entre as contas do usuário: a de outro usuário volta vazia, como se não existisse.
    Optional<Conta> findByIdAndUsuarioId(Long id, Long usuarioId);
}
