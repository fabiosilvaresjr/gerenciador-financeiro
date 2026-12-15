package com.gerenciador.financas.ferramentas;

import com.gerenciador.financas.security.RegraDaSenha;

import java.io.IOException;
import java.io.InputStream;
import java.io.PrintStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;

/**
 * Gera o hash BCrypt de uma senha para o script casa/scripts/redefinir-senha.sh. Não sobe o Spring:
 * lê a senha da ENTRADA PADRÃO (nunca de argumento, que aparece no `ps`), confere a mesma regra do
 * cadastro e imprime só o hash, com o mesmo codificador que a API usa no login (RegraDaSenha).
 *
 * Roda de dentro do jar da API (o Spring Boot guarda as classes em BOOT-INF/, por isso o launcher):
 * <pre>
 *   printf '%s\n' "$senha" | java -cp financas.jar \
 *       -Dloader.main=com.gerenciador.financas.ferramentas.GerarHashDeSenha \
 *       org.springframework.boot.loader.launch.PropertiesLauncher
 * </pre>
 * Saída: 0 com o hash na saída padrão; 2 com o motivo na saída de erro (que nunca repete a senha).
 */
public final class GerarHashDeSenha {

    static final int SENHA_RECUSADA = 2;

    // Uma senha de verdade tem no máximo 72 bytes; isto só evita ler uma entrada sem fim.
    private static final int LIMITE_DA_ENTRADA = 1024;

    private GerarHashDeSenha() {
    }

    public static void main(String[] args) throws IOException {
        System.exit(executar(args, System.in, System.out, System.err));
    }

    static int executar(String[] args, InputStream entrada, PrintStream saida, PrintStream erros)
            throws IOException {
        if (args.length > 0) {
            erros.println("A senha vem pela entrada padrão, nunca como argumento.");
            return SENHA_RECUSADA;
        }
        String senha = lerSenha(entrada);
        String problema = senha == null ? "A senha não é um texto UTF-8 válido." : problemaDaSenha(senha);
        if (problema != null) {
            erros.println(problema);
            return SENHA_RECUSADA;
        }
        saida.println(RegraDaSenha.codificador().encode(senha));
        return 0;
    }

    /** A entrada inteira em UTF-8, sem a quebra de linha do fim (a do printf); null se não for UTF-8. */
    private static String lerSenha(InputStream entrada) throws IOException {
        byte[] bytes = entrada.readNBytes(LIMITE_DA_ENTRADA + 1);
        String texto;
        try {
            texto = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes))
                    .toString();
        } catch (CharacterCodingException e) {
            return null;
        }
        return texto.endsWith("\n") ? texto.substring(0, texto.length() - 1) : texto;
    }

    /** As mesmas regras do RegisterRequestDTO (@NotBlank, @Size(min), @CabeNoBcrypt). */
    static String problemaDaSenha(String senha) {
        if (senha.contains("\n") || senha.contains("\r")) {
            return "A senha não pode ter quebra de linha.";
        }
        if (senha.isBlank()) {
            return "A senha é obrigatória.";
        }
        if (senha.length() < RegraDaSenha.MINIMO_DE_CARACTERES) {
            return "A senha deve ter no mínimo 6 caracteres.";
        }
        if (!RegraDaSenha.cabeNoBcrypt(senha)) {
            return "A senha deve ter no máximo 72 bytes: até 72 caracteres sem acento"
                    + " (letras com acento contam como 2).";
        }
        return null;
    }
}
