<?php
declare(strict_types=1);

require_once __DIR__ . '/Db.php';
require_once __DIR__ . '/Ids.php';
require_once __DIR__ . '/Roteador.php';

// PDFs anexados a um assunto: upload validado e entrega protegida. Modelado em BauArquivos e Prints.
// A linha em anexos só nasce aqui; a sincronização apenas lista e apaga.
class Anexos
{
    public const LIMITE_BYTES = 10 * 1024 * 1024;
    private const MSG_GRANDE = 'O PDF passou de 10 MB.';
    private const MSG_TIPO = 'Envie um arquivo PDF.';

    public function __construct(private Db $db, private string $pasta)
    {
    }

    // Corpo acima de post_max_size: o PHP esvazia $_FILES e $_POST (ver Prints::conferirEnvio).
    public static function conferirEnvio(array $arquivos, array $post, int $tamanhoCorpo, string $tipoConteudo): void
    {
        $multipart = str_starts_with(strtolower($tipoConteudo), 'multipart/form-data');
        if ($arquivos === [] && $post === [] && $multipart && $tamanhoCorpo > 0) {
            throw new HttpErro(self::MSG_GRANDE, 'arquivo_grande', 413);
        }
    }

    // Campos do formulário devem ser texto: array vira "Array to string conversion" e corrompe o JSON da resposta.
    public static function conferirCampos(mixed $id, mixed $assuntoId, mixed $nome): void
    {
        if (!is_string($id)) {
            throw new HttpErro('Identificador inválido.', 'identificador_invalido', 400);
        }
        if (!is_string($assuntoId)) {
            throw new HttpErro('Assunto inválido.', 'assunto_invalido', 400);
        }
        if (!is_string($nome)) {
            throw new HttpErro('Nome do arquivo inválido.', 'nome_invalido', 400);
        }
    }

    // Nome original sem caminho nem caracteres de controle, até 255 caracteres. Vazio vira "arquivo".
    public static function limparNome(string $nome): string
    {
        $base = basename(str_replace('\\', '/', $nome));
        $base = trim((string) preg_replace('/[\x00-\x1F\x7F]/u', '', $base));
        if ($base === '' || $base === '.' || $base === '..') {
            $base = 'arquivo';
        }
        return mb_substr($base, 0, 255, 'UTF-8');
    }

    // Grava o PDF e cria a linha. Id já existente devolve a linha, sem gravar nada.
    public function receber(string $id, string $assuntoId, string $caminhoTemp, string $nome): array
    {
        if (!Ids::valido($id)) {
            throw new HttpErro('Identificador inválido.', 'identificador_invalido', 400);
        }
        $existente = $this->buscar($id);
        if ($existente !== null) {
            return $this->formatar($existente);
        }
        $bytes = (int) filesize($caminhoTemp);
        if ($bytes > self::LIMITE_BYTES) {
            throw new HttpErro(self::MSG_GRANDE, 'arquivo_grande', 413);
        }
        if (!$this->ehPdf($caminhoTemp)) {
            throw new HttpErro(self::MSG_TIPO, 'tipo_invalido', 415);
        }
        if (!$this->assuntoVivo($assuntoId)) {
            throw new HttpErro('Assunto não encontrado. Escolha outro assunto.', 'assunto_invalido', 400);
        }

        $nomeLimpo = self::limparNome($nome);
        $arquivo = $id . '.pdf';
        $destino = $this->pasta . '/' . $arquivo;
        if (!is_dir($this->pasta)) {
            mkdir($this->pasta, 0775, true);
        }

        try {
            $this->db->transacao(function () use ($id, $assuntoId, $arquivo, $nomeLimpo, $bytes, $caminhoTemp, $destino) {
                $rev = $this->db->proximoRev();
                $agora = $this->db->agoraMs();
                $this->db->pdo()->prepare(
                    'INSERT INTO anexos (id, rev, criado_em, atualizado_em, assunto_id, arquivo, arquivo_nome, arquivo_bytes)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
                )->execute([$id, $rev, $agora, $agora, $assuntoId, $arquivo, $nomeLimpo, $bytes]);
                if (!copy($caminhoTemp, $destino)) {
                    throw new RuntimeException("Falha ao gravar o anexo $id.");
                }
            });
        } catch (PDOException $e) {
            // Corrida: outro envio com o mesmo id gravou antes. A transação já desfez este.
            $existente = $this->buscar($id);
            if ($existente === null) {
                throw $e;
            }
            return $this->formatar($existente);
        }
        return $this->formatar($this->buscar($id));
    }

    // Caminho e nome de um anexo vivo. Inexistente ou apagado: 404.
    public function arquivo(string $id): array
    {
        $linha = Ids::valido($id) ? $this->buscar($id) : null;
        if ($linha === null || $linha['apagado_em'] !== null || !$linha['arquivo']) {
            throw new HttpErro('Anexo não encontrado.', 'anexo_nao_encontrado', 404);
        }
        return [
            'caminho' => $this->pasta . '/' . basename((string) $linha['arquivo']),
            'nome' => (string) $linha['arquivo_nome'],
        ];
    }

    // PDF de verdade: tipo detectado pelo conteúdo e início "%PDF-" (o nome enviado não conta).
    private function ehPdf(string $caminho): bool
    {
        if ((new finfo(FILEINFO_MIME_TYPE))->file($caminho) !== 'application/pdf') {
            return false;
        }
        $h = fopen($caminho, 'rb');
        $inicio = $h ? (string) fread($h, 5) : '';
        if ($h) {
            fclose($h);
        }
        return $inicio === '%PDF-';
    }

    private function assuntoVivo(string $assuntoId): bool
    {
        $st = $this->db->pdo()->prepare('SELECT id FROM assuntos WHERE id = ? AND apagado_em IS NULL');
        $st->execute([$assuntoId]);
        return $st->fetch() !== false;
    }

    private function buscar(string $id): ?array
    {
        $st = $this->db->pdo()->prepare('SELECT * FROM anexos WHERE id = ?');
        $st->execute([$id]);
        $linha = $st->fetch();
        return $linha === false ? null : $linha;
    }

    private function formatar(array $linha): array
    {
        foreach (['rev', 'criado_em', 'atualizado_em', 'arquivo_bytes'] as $campo) {
            if (isset($linha[$campo])) {
                $linha[$campo] = (int) $linha[$campo];
            }
        }
        return $linha;
    }
}
