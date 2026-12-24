<?php
declare(strict_types=1);

require_once __DIR__ . '/Db.php';
require_once __DIR__ . '/Ids.php';

// Erro de um item da sincronização; a mensagem é mostrada ao usuário.
// Vai para 'rejeitados' da resposta; só o envelope malformado vira erro HTTP.
final class SyncErro extends RuntimeException
{
    public function __construct(string $mensagem, public string $codigo = 'sincronizacao_invalida', public int $status = 400)
    {
        parent::__construct($mensagem);
    }
}

// Sincronização por rev: enviar (cliente -> servidor) e puxar (servidor -> cliente).
// Campos aceitos por entidade e seus tipos são listas brancas; id, rev e datas são do servidor.
final class Sync
{
    public const ENTIDADES = ['materias', 'assuntos', 'notas', 'prints', 'anexos', 'bau_itens', 'bau_categorias', 'cards', 'atividade'];

    // Tipo de cada campo: str, int, ou com sufixo "null" quando a coluna aceita NULL.
    private const TIPOS = [
        'materias' => ['nome' => 'str', 'cor' => 'str', 'ordem' => 'int', 'icone' => 'strnull'],
        'assuntos' => ['materia_id' => 'str', 'titulo' => 'str', 'etiquetas' => 'str', 'ordem' => 'int'],
        'notas' => ['assunto_id' => 'str', 'texto' => 'str', 'ordem' => 'int'],
        'prints' => ['assunto_id' => 'str', 'ordem' => 'int'], // criação é pelo upload (Task 4)
        'anexos' => ['assunto_id' => 'str'], // criação é pelo upload
        'bau_itens' => [
            'tipo' => 'str', 'url' => 'strnull', 'titulo' => 'strnull', 'autor' => 'strnull', 'imagem' => 'strnull',
            'duracao_s' => 'intnull', 'estado' => 'strnull', 'pagina' => 'intnull', 'materia_id' => 'strnull', 'nota' => 'strnull',
            'categoria_id' => 'strnull',
        ],
        'bau_categorias' => ['nome' => 'str', 'ordem' => 'int'],
        'cards' => [
            'assunto_id' => 'strnull', 'materia_id' => 'strnull', 'tipo' => 'str', 'conteudo' => 'str', 'origem' => 'strnull',
            'proxima_em' => 'intnull', 'intervalo_dias' => 'int', 'repeticoes' => 'int',
        ],
        'atividade' => [],
    ];

    // Campos obrigatórios para criar uma linha nova, e padrões para os que faltam.
    // Tamanho máximo, em caracteres, dos campos de texto: o VARCHAR da coluna (schema.sql).
    // Campos TEXT usam 16383 caracteres, que cabem em 65535 bytes mesmo em utf8mb4.
    private const TAMANHOS = [
        'materias' => ['nome' => 120, 'cor' => 9, 'icone' => 40],
        'assuntos' => ['materia_id' => 36, 'titulo' => 200, 'etiquetas' => 16383],
        'notas' => ['assunto_id' => 36, 'texto' => 16383],
        'prints' => ['assunto_id' => 36],
        'anexos' => ['assunto_id' => 36],
        'bau_itens' => ['tipo' => 8, 'url' => 16383, 'titulo' => 300, 'autor' => 200, 'imagem' => 16383, 'estado' => 12, 'materia_id' => 36, 'nota' => 16383, 'categoria_id' => 36],
        'bau_categorias' => ['nome' => 60],
        'cards' => ['assunto_id' => 36, 'materia_id' => 36, 'tipo' => 10, 'conteudo' => 16383, 'origem' => 16383],
        'atividade' => [],
    ];

    // Campos obrigatórios para criar uma linha nova, e padrões para os que faltam.
    private const OBRIGATORIOS = [
        'materias' => ['nome', 'cor'],
        'assuntos' => ['materia_id', 'titulo'],
        'notas' => ['assunto_id', 'texto'],
        'bau_itens' => ['tipo'],
        'bau_categorias' => ['nome'],
        'cards' => ['tipo', 'conteudo'],
        'atividade' => [],
    ];
    private const PADROES = [
        'assuntos' => ['etiquetas' => ''],
    ];

    private Db $db;
    /** @var string[] arquivos de itens apagados; removidos do disco só depois que a transação grava */
    private array $arquivosApagados = [];

    // $pastas: entidade => pasta dos arquivos (prints, bau_itens). Sem a pasta, apagar só marca apagado_em.
    public function __construct(Db $db, private array $pastas = [])
    {
        $this->db = $db;
    }

    // Grava cada item válido em um savepoint próprio, tudo em uma transação.
    // Itens inválidos ou recusados vão para 'rejeitados' e não gravam nada.
    // rev_atual = maior rev gravada nesta chamada (0 se nada foi gravado).
    public function enviar(array $mudancas): array
    {
        $pdo = $this->db->pdo();
        $this->arquivosApagados = [];
        $resultado = $this->db->transacao(function () use ($mudancas, $pdo) {
            $maiorRev = 0;
            $conflitos = [];
            $rejeitados = [];
            foreach ($mudancas as $i => $bruta) {
                try {
                    $m = $this->normalizar($bruta);
                } catch (SyncErro $e) {
                    $rejeitados[] = $this->rejeicao($bruta, $e);
                    continue;
                }
                $ponto = 'item_' . $i;
                $pdo->exec("SAVEPOINT $ponto");
                try {
                    [$rev, $conflito] = $this->gravar($m);
                    $pdo->exec("RELEASE SAVEPOINT $ponto");
                } catch (SyncErro $e) {
                    $pdo->exec("ROLLBACK TO SAVEPOINT $ponto");
                    $pdo->exec("RELEASE SAVEPOINT $ponto");
                    $rejeitados[] = $this->rejeicao($m, $e);
                    continue;
                }
                if ($conflito !== null) {
                    $conflitos[] = $conflito;
                }
                if ($rev !== null) {
                    $maiorRev = max($maiorRev, $rev);
                }
            }
            return ['rev_atual' => $maiorRev, 'conflitos' => $conflitos, 'rejeitados' => $rejeitados];
        });
        foreach ($this->arquivosApagados as $caminho) {
            @unlink($caminho);
        }
        return $resultado;
    }

    // Devolve tudo com rev > $desde, inclusive apagado. rev_atual = maior rev devolvida (ou $desde).
    public function puxar(int $desde): array
    {
        $mudancas = [];
        $revAtual = $desde;
        foreach (self::ENTIDADES as $entidade) {
            $st = $this->db->pdo()->prepare("SELECT * FROM $entidade WHERE rev > ? ORDER BY rev, id");
            $st->execute([$desde]);
            $linhas = $st->fetchAll();
            foreach ($linhas as $linha) {
                $revAtual = max($revAtual, (int) $linha['rev']);
            }
            $mudancas[$entidade] = $linhas;
        }
        return ['rev_atual' => $revAtual, 'mudancas' => $mudancas];
    }

    private function rejeicao(mixed $bruta, SyncErro $e): array
    {
        $ler = fn(string $chave) => is_array($bruta) && is_scalar($bruta[$chave] ?? null) ? (string) $bruta[$chave] : null;
        return ['entidade' => $ler('entidade'), 'id' => $ler('id'), 'codigo' => $e->codigo, 'erro' => $e->getMessage()];
    }

    // Valida o formato de uma mudança e devolve a forma normalizada.
    private function normalizar(mixed $m): array
    {
        if (!is_array($m)) {
            throw new SyncErro('Mudança inválida.');
        }
        $entidade = $m['entidade'] ?? null;
        if (!is_string($entidade) || !in_array($entidade, self::ENTIDADES, true)) {
            throw new SyncErro('Entidade desconhecida.');
        }
        $id = $m['id'] ?? null;
        if (!is_string($id) || !$this->idValido($entidade, $id)) {
            throw new SyncErro('Identificador inválido.');
        }
        $baseRev = $m['base_rev'] ?? null;
        if ($baseRev !== null && !is_int($baseRev)) {
            throw new SyncErro('Revisão base inválida.');
        }
        $campos = is_array($m['campos'] ?? null) ? $m['campos'] : [];
        $campos = array_intersect_key($campos, self::TIPOS[$entidade]);
        foreach ($campos as $campo => $valor) {
            if (!$this->tipoValido(self::TIPOS[$entidade][$campo], $valor)) {
                throw new SyncErro("Campo inválido: $campo.", 'campo_invalido');
            }
            if (is_string($valor) && mb_strlen($valor, 'UTF-8') > (self::TAMANHOS[$entidade][$campo] ?? PHP_INT_MAX)) {
                throw new SyncErro("Campo muito longo: $campo.", 'campo_invalido');
            }
        }
        return [
            'entidade' => $entidade,
            'id' => $id,
            'campos' => $campos,
            'base_rev' => $baseRev,
            'apagar' => !empty($m['apagar']),
        ];
    }

    private function tipoValido(string $tipo, mixed $valor): bool
    {
        $anulavel = str_ends_with($tipo, 'null');
        $base = $anulavel ? substr($tipo, 0, -4) : $tipo;
        if ($valor === null) {
            return $anulavel;
        }
        return $base === 'str' ? is_string($valor) : is_int($valor);
    }

    private function idValido(string $entidade, string $id): bool
    {
        if ($entidade === 'atividade') {
            return (bool) preg_match('/^\d{4}-\d{2}-\d{2}$/', $id);
        }
        return Ids::valido($id);
    }

    // Grava uma mudança normalizada. Devolve [rev gravada ou null, conflito ou null].
    // Roda dentro de savepoint; lança SyncErro para rejeitar o item sem gravar nada dele.
    private function gravar(array $m): array
    {
        $entidade = $m['entidade'];
        $linha = $this->buscar($entidade, $m['id']);

        if ($m['apagar']) {
            if ($linha === null || $linha['apagado_em'] !== null) {
                return [null, null]; // nunca sincronizada ou já apagada: no-op
            }
            $rev = $this->db->proximoRev();
            $agora = $this->db->agoraMs();
            $this->db->pdo()->prepare("UPDATE $entidade SET rev = ?, atualizado_em = ?, apagado_em = ? WHERE id = ?")
                ->execute([$rev, $agora, $agora, $m['id']]);
            $this->marcarArquivoParaRemover($entidade, $linha);
            return [$rev, null];
        }

        // Edição de item apagado: notas voltam (a edição não pode sumir); os outros são recusados.
        $ressuscitar = $linha !== null && $linha['apagado_em'] !== null;
        if ($ressuscitar && $entidade !== 'notas') {
            throw new SyncErro('Este item foi apagado em outro aparelho.', 'apagado');
        }

        $campos = $m['campos'];
        $conflito = null;
        if ($linha !== null && !$ressuscitar && $entidade === 'notas' && array_key_exists('texto', $campos)) {
            // Reenvio de criação (base_rev null) conta como base 0: texto igual não gera nada.
            $base = $m['base_rev'] ?? 0;
            if ($campos['texto'] !== $linha['texto'] && $base < (int) $linha['rev']) {
                $conflito = $this->criarCopiaEmConflito($linha, $campos['texto'], $base);
                unset($campos['texto']);
            } elseif ($m['base_rev'] === null && $campos['texto'] === $linha['texto']) {
                unset($campos['texto']);
            }
        }

        if ($entidade === 'bau_itens') {
            $this->conferirTipoBau($linha, $campos);
        }

        if ($linha === null) {
            if ($entidade === 'prints') {
                throw new SyncErro('Imagens são enviadas pelo upload, não pela sincronização.', 'criacao_nao_permitida');
            }
            if ($entidade === 'anexos') {
                throw new SyncErro('Anexos são enviados pelo upload, não pela sincronização.', 'criacao_nao_permitida');
            }
            return [$this->inserir($entidade, $m['id'], $campos), $conflito];
        }
        if ($campos === [] && !$ressuscitar) {
            return [null, $conflito];
        }
        return [$this->atualizar($entidade, $m['id'], $campos, $ressuscitar), $conflito];
    }

    // O nome do arquivo vem do banco (id.ext, gravado pelo upload); basename garante que nada sai da pasta.
    private function marcarArquivoParaRemover(string $entidade, array $linha): void
    {
        $pasta = $this->pastas[$entidade] ?? null;
        $arquivo = (string) ($linha['arquivo'] ?? '');
        if ($pasta !== null && $arquivo !== '') {
            $this->arquivosApagados[] = $pasta . '/' . basename($arquivo);
        }
    }

    // Item do tipo 'arquivo' só nasce pelo upload (precisa do arquivo no disco) e não troca de tipo.
    private function conferirTipoBau(?array $linha, array $campos): void
    {
        if (!array_key_exists('tipo', $campos)) {
            return;
        }
        if ($linha !== null && $linha['tipo'] === 'arquivo' && $campos['tipo'] !== 'arquivo') {
            throw new SyncErro('O tipo de um arquivo não pode mudar.', 'campo_invalido');
        }
        if ($campos['tipo'] === 'arquivo' && ($linha === null || $linha['tipo'] !== 'arquivo')) {
            throw new SyncErro('Arquivos são enviados pelo upload, não pela sincronização.', 'criacao_nao_permitida');
        }
    }

    private function inserir(string $entidade, string $id, array $campos): int
    {
        $campos += self::PADROES[$entidade] ?? [];
        foreach (self::OBRIGATORIOS[$entidade] as $obrigatorio) {
            if (!array_key_exists($obrigatorio, $campos)) {
                throw new SyncErro("Campo obrigatório ausente: $obrigatorio.", 'campo_obrigatorio');
            }
        }
        $rev = $this->db->proximoRev();
        $agora = $this->db->agoraMs();
        $colunas = array_merge(['id', 'rev', 'criado_em', 'atualizado_em'], array_keys($campos));
        $marcas = implode(', ', array_fill(0, count($colunas), '?'));
        $sql = "INSERT INTO $entidade (" . implode(', ', $colunas) . ") VALUES ($marcas)";
        $this->db->pdo()->prepare($sql)->execute([$id, $rev, $agora, $agora, ...array_values($campos)]);
        return $rev;
    }

    private function atualizar(string $entidade, string $id, array $campos, bool $reviver = false): int
    {
        $rev = $this->db->proximoRev();
        $agora = $this->db->agoraMs();
        $atribuicoes = array_map(fn($c) => "$c = ?", array_keys($campos));
        if ($reviver) {
            $atribuicoes[] = 'apagado_em = NULL';
        }
        $valores = [...array_values($campos), $rev];
        // Reordenar assunto não é editar: atualizado_em decide o "último assunto" do Início.
        if ($entidade !== 'assuntos' || array_keys($campos) !== ['ordem']) {
            $atribuicoes[] = 'atualizado_em = ?';
            $valores = [...array_values($campos), $agora, $rev];
        }
        $atribuicoes[] = 'rev = ?';
        $sql = 'UPDATE ' . $entidade . ' SET ' . implode(', ', $atribuicoes) . ' WHERE id = ?';
        $this->db->pdo()->prepare($sql)->execute([...$valores, $id]);
        return $rev;
    }

    // Servidor mantém o texto dele; o texto enviado vira nota nova logo depois no mesmo assunto.
    // O id da cópia é determinístico (nota, base, texto): reenviar a mesma mudança não duplica.
    private function criarCopiaEmConflito(array $original, string $textoEnviado, int $base): array
    {
        $novaId = substr(hash('sha256', $original['id'] . '|' . $base . '|' . $textoEnviado), 0, 32);
        $existe = $this->buscar('notas', $novaId);
        if ($existe === null) {
            $rev = $this->db->proximoRev();
            $agora = $this->db->agoraMs();
            $this->db->pdo()->prepare(
                'INSERT INTO notas (id, rev, criado_em, atualizado_em, assunto_id, texto, ordem) VALUES (?, ?, ?, ?, ?, ?, ?)'
            )->execute([$novaId, $rev, $agora, $agora, $original['assunto_id'], 'Conflito: ' . $textoEnviado, (int) $original['ordem'] + 1]);
        }
        return ['entidade' => 'notas', 'id' => $original['id'], 'nova_nota_id' => $novaId];
    }

    private function buscar(string $entidade, string $id): ?array
    {
        $st = $this->db->pdo()->prepare("SELECT * FROM $entidade WHERE id = ?");
        $st->execute([$id]);
        $linha = $st->fetch();
        return $linha === false ? null : $linha;
    }
}
