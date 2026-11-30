<?php
declare(strict_types=1);

require_once __DIR__ . '/Db.php';
require_once __DIR__ . '/Ids.php';
require_once __DIR__ . '/Roteador.php';

// Prints (imagens de estudo): upload validado e entrega protegida.
// Criação só pelo upload; a sincronização não cria linhas em prints.
class Prints
{
    private const LIMITE_BYTES = 8 * 1024 * 1024;
    private const EXTENSOES = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];

    public function __construct(private Db $db, private string $pasta)
    {
    }

    // Com corpo acima de post_max_size o PHP esvazia $_FILES e $_POST: sem isso, o usuário veria "Envie uma imagem".
    // Só vale para multipart sem campos nem arquivos com CONTENT_LENGTH > 0.
    public static function conferirEnvio(array $arquivos, array $post, int $tamanhoCorpo, string $tipoConteudo): void
    {
        $multipart = str_starts_with(strtolower($tipoConteudo), 'multipart/form-data');
        if ($arquivos === [] && $post === [] && $multipart && $tamanhoCorpo > 0) {
            throw new HttpErro('A imagem passou de 8 MB.', 'imagem_grande', 413);
        }
    }

    // Campos do formulário devem ser texto: array vira "Array to string conversion" e corrompe o JSON da resposta.
    public static function conferirCampos(mixed $id, mixed $assuntoId, mixed $ordem): void
    {
        if (!is_string($id)) {
            throw new HttpErro('Identificador inválido.', 'identificador_invalido', 400);
        }
        if (!is_string($assuntoId)) {
            throw new HttpErro('Assunto inválido.', 'assunto_invalido', 400);
        }
        if (!is_string($ordem) || !preg_match('/^-?\d{1,9}$/', $ordem)) {
            throw new HttpErro('Ordem inválida.', 'ordem_invalida', 400);
        }
    }

    // Grava a imagem enviada e cria a linha com um rev novo. Id já existente: devolve a linha, sem gravar.
    public function receber(string $id, string $assuntoId, string $caminhoTemp, int $ordem): array
    {
        if (!Ids::valido($id)) {
            throw new HttpErro('Identificador inválido.', 'identificador_invalido', 400);
        }
        $existente = $this->buscar($id);
        if ($existente !== null) {
            return $this->formatar($existente);
        }
        if (filesize($caminhoTemp) > self::LIMITE_BYTES) {
            throw new HttpErro('A imagem passou de 8 MB.', 'imagem_grande', 413);
        }
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file($caminhoTemp);
        if (!isset(self::EXTENSOES[$mime])) {
            throw new HttpErro('Esse arquivo não é uma imagem. Envie JPG, PNG ou WebP.', 'tipo_invalido', 415);
        }
        $medidas = getimagesize($caminhoTemp);
        if ($medidas === false) {
            throw new HttpErro('Esse arquivo não é uma imagem. Envie JPG, PNG ou WebP.', 'tipo_invalido', 415);
        }
        if (!$this->assuntoVivo($assuntoId)) {
            throw new HttpErro('Assunto não encontrado. Escolha outro assunto.', 'assunto_invalido', 400);
        }

        if (!is_dir($this->pasta)) {
            mkdir($this->pasta, 0775, true);
        }
        $arquivo = $id . '.' . self::EXTENSOES[$mime];
        $destino = $this->pasta . '/' . $arquivo;

        try {
            $this->db->transacao(function () use ($id, $assuntoId, $arquivo, $medidas, $ordem, $caminhoTemp, $destino) {
                $rev = $this->db->proximoRev();
                $agora = $this->db->agoraMs();
                $this->db->pdo()->prepare(
                    'INSERT INTO prints (id, rev, criado_em, atualizado_em, assunto_id, arquivo, largura, altura, ordem, transcricao, tentativas)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )->execute([$id, $rev, $agora, $agora, $assuntoId, $arquivo, $medidas[0], $medidas[1], $ordem, 'pendente', 0]);
                if (!copy($caminhoTemp, $destino)) {
                    throw new RuntimeException("Falha ao gravar o arquivo do print $id.");
                }
            });
        } catch (PDOException $e) {
            // Corrida: outro envio com o mesmo id gravou antes do INSERT. A transação já desfez o rev deste envio.
            $existente = $this->buscar($id);
            if ($existente === null) {
                throw $e;
            }
            return $this->formatar($existente);
        }

        return $this->formatar($this->buscar($id));
    }

    // Caminho do arquivo de um print vivo. Inexistente ou apagado: 404.
    public function caminhoArquivo(string $id): string
    {
        $linha = $this->buscar($id);
        if ($linha === null || $linha['apagado_em'] !== null) {
            throw new HttpErro('Print não encontrado.', 'print_nao_encontrado', 404);
        }
        return $this->pasta . '/' . $linha['arquivo'];
    }

    private function assuntoVivo(string $assuntoId): bool
    {
        $st = $this->db->pdo()->prepare('SELECT id FROM assuntos WHERE id = ? AND apagado_em IS NULL');
        $st->execute([$assuntoId]);
        return $st->fetch() !== false;
    }

    protected function buscar(string $id): ?array
    {
        $st = $this->db->pdo()->prepare('SELECT * FROM prints WHERE id = ?');
        $st->execute([$id]);
        $linha = $st->fetch();
        return $linha === false ? null : $linha;
    }

    // Números voltam como int independente do driver (MySQL e SQLite diferem).
    private function formatar(array $linha): array
    {
        foreach (['rev', 'criado_em', 'atualizado_em', 'largura', 'altura', 'ordem', 'tentativas'] as $campo) {
            if ($linha[$campo] !== null) {
                $linha[$campo] = (int) $linha[$campo];
            }
        }
        return $linha;
    }
}
