<?php
declare(strict_types=1);

require_once __DIR__ . '/Db.php';
require_once __DIR__ . '/Ids.php';
require_once __DIR__ . '/Roteador.php';

// Arquivos do Baú (fotos e PDFs): upload validado e entrega protegida. Modelado em Prints.
// A linha em bau_itens (tipo 'arquivo') só nasce aqui; a sincronização não cria nem muda o tipo.
class BauArquivos
{
    public const LIMITE_BYTES = 10 * 1024 * 1024;
    private const EXTENSOES = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
        'application/pdf' => 'pdf',
    ];
    private const MSG_GRANDE = 'O arquivo passou de 10 MB.';
    private const MSG_TIPO = 'Envie uma foto (JPG, PNG ou WebP) ou um PDF.';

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

    // Campos do formulário: id e nome texto; categoria texto ou ausente.
    public static function conferirCampos(mixed $id, mixed $nome, mixed $categoriaId): void
    {
        if (!is_string($id)) {
            throw new HttpErro('Identificador inválido.', 'identificador_invalido', 400);
        }
        if (!is_string($nome)) {
            throw new HttpErro('Nome do arquivo inválido.', 'nome_invalido', 400);
        }
        if ($categoriaId !== null && (!is_string($categoriaId) || ($categoriaId !== '' && !Ids::valido($categoriaId)))) {
            throw new HttpErro('Categoria inválida.', 'categoria_invalida', 400);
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

    // Grava o arquivo e cria o item. Id já existente devolve a linha, sem gravar nada.
    // A categoria não é conferida: ela pode ainda estar na fila de sincronização do aparelho.
    public function receber(string $id, string $caminhoTemp, string $nome, ?string $categoriaId): array
    {
        if (!Ids::valido($id)) {
            throw new HttpErro('Identificador inválido.', 'identificador_invalido', 400);
        }
        $existente = $this->buscar($id);
        if ($existente !== null) {
            if ($existente['tipo'] !== 'arquivo') {
                throw new HttpErro('Identificador inválido.', 'identificador_invalido', 400);
            }
            return $this->formatar($existente);
        }
        $bytes = (int) filesize($caminhoTemp);
        if ($bytes > self::LIMITE_BYTES) {
            throw new HttpErro(self::MSG_GRANDE, 'arquivo_grande', 413);
        }
        $mime = (string) (new finfo(FILEINFO_MIME_TYPE))->file($caminhoTemp);
        if (!isset(self::EXTENSOES[$mime]) || !$this->conteudoConfere($mime, $caminhoTemp)) {
            throw new HttpErro(self::MSG_TIPO, 'tipo_invalido', 415);
        }

        $nomeLimpo = self::limparNome($nome);
        $titulo = mb_substr(pathinfo($nomeLimpo, PATHINFO_FILENAME) ?: $nomeLimpo, 0, 300, 'UTF-8');
        $arquivo = $id . '.' . self::EXTENSOES[$mime];
        $destino = $this->pasta . '/' . $arquivo;
        if (!is_dir($this->pasta)) {
            mkdir($this->pasta, 0775, true);
        }
        $categoria = $categoriaId === '' ? null : $categoriaId;

        try {
            $this->db->transacao(function () use ($id, $titulo, $arquivo, $nomeLimpo, $mime, $bytes, $categoria, $caminhoTemp, $destino) {
                $rev = $this->db->proximoRev();
                $agora = $this->db->agoraMs();
                $this->db->pdo()->prepare(
                    'INSERT INTO bau_itens (id, rev, criado_em, atualizado_em, tipo, titulo, categoria_id, arquivo, arquivo_nome, arquivo_mime, arquivo_bytes)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )->execute([$id, $rev, $agora, $agora, 'arquivo', $titulo, $categoria, $arquivo, $nomeLimpo, $mime, $bytes]);
                if (!copy($caminhoTemp, $destino)) {
                    throw new RuntimeException("Falha ao gravar o arquivo do Baú $id.");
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

    // Caminho, tipo e nome de um arquivo vivo. Inexistente, apagado ou outro tipo de item: 404.
    public function arquivo(string $id): array
    {
        $linha = Ids::valido($id) ? $this->buscar($id) : null;
        if ($linha === null || $linha['apagado_em'] !== null || $linha['tipo'] !== 'arquivo' || !$linha['arquivo']) {
            throw new HttpErro('Arquivo não encontrado.', 'arquivo_nao_encontrado', 404);
        }
        return [
            'caminho' => $this->pasta . '/' . $linha['arquivo'],
            'mime' => (string) $linha['arquivo_mime'],
            'nome' => (string) $linha['arquivo_nome'],
        ];
    }

    // O conteúdo precisa ser do tipo detectado: imagem legível, ou PDF que começa com %PDF-.
    private function conteudoConfere(string $mime, string $caminho): bool
    {
        if ($mime === 'application/pdf') {
            $h = fopen($caminho, 'rb');
            $inicio = $h ? (string) fread($h, 5) : '';
            if ($h) {
                fclose($h);
            }
            return $inicio === '%PDF-';
        }
        return @getimagesize($caminho) !== false;
    }

    private function buscar(string $id): ?array
    {
        $st = $this->db->pdo()->prepare('SELECT * FROM bau_itens WHERE id = ?');
        $st->execute([$id]);
        $linha = $st->fetch();
        return $linha === false ? null : $linha;
    }

    private function formatar(array $linha): array
    {
        foreach (['rev', 'criado_em', 'atualizado_em', 'arquivo_bytes', 'duracao_s', 'pagina'] as $campo) {
            if (isset($linha[$campo])) {
                $linha[$campo] = (int) $linha[$campo];
            }
        }
        return $linha;
    }
}
