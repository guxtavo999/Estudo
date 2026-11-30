<?php
declare(strict_types=1);

require_once __DIR__ . '/Db.php';

// Erro de sincronização cuja mensagem é mostrada ao usuário (HTTP 400).
final class SyncErro extends RuntimeException
{
    public function __construct(string $mensagem, public string $codigo = 'sincronizacao_invalida', public int $status = 400)
    {
        parent::__construct($mensagem);
    }
}

// Sincronização por rev: enviar (cliente -> servidor) e puxar (servidor -> cliente).
// Campos aceitos por entidade são lista branca; id, rev e datas são sempre do servidor.
final class Sync
{
    public const ENTIDADES = ['materias', 'assuntos', 'notas', 'prints', 'bau_itens', 'cards', 'atividade'];

    private const CAMPOS = [
        'materias' => ['nome', 'cor', 'ordem'],
        'assuntos' => ['materia_id', 'titulo', 'etiquetas'],
        'notas' => ['assunto_id', 'texto', 'ordem'],
        'prints' => ['assunto_id', 'ordem'], // criação é pelo upload (Task 4)
        'bau_itens' => ['tipo', 'url', 'titulo', 'autor', 'imagem', 'duracao_s', 'estado', 'pagina', 'materia_id', 'nota'],
        'cards' => ['assunto_id', 'materia_id', 'tipo', 'conteudo', 'origem', 'proxima_em', 'intervalo_dias', 'repeticoes'],
        'atividade' => [],
    ];

    // Campos obrigatórios para criar uma linha nova, e padrões para os que faltam.
    private const OBRIGATORIOS = [
        'materias' => ['nome', 'cor'],
        'assuntos' => ['materia_id', 'titulo'],
        'notas' => ['assunto_id', 'texto'],
        'bau_itens' => ['tipo'],
        'cards' => ['tipo', 'conteudo'],
        'atividade' => [],
    ];
    private const PADROES = [
        'assuntos' => ['etiquetas' => ''],
    ];

    private Db $db;

    public function __construct(Db $db)
    {
        $this->db = $db;
    }

    // Grava todas as mudanças em uma transação. Valida tudo antes de gravar qualquer coisa.
    // rev_atual = maior rev gravada nesta chamada (0 se nada foi gravado).
    public function enviar(array $mudancas): array
    {
        $normalizadas = array_map(fn($m) => $this->normalizar($m), $mudancas);

        return $this->db->transacao(function () use ($normalizadas) {
            $maiorRev = 0;
            $conflitos = [];
            foreach ($normalizadas as $m) {
                [$rev, $conflito] = $this->gravar($m);
                if ($conflito !== null) {
                    $conflitos[] = $conflito;
                }
                if ($rev !== null) {
                    $maiorRev = max($maiorRev, $rev);
                }
            }
            return ['rev_atual' => $maiorRev, 'conflitos' => $conflitos];
        });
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
        return [
            'entidade' => $entidade,
            'id' => $id,
            'campos' => array_intersect_key($campos, array_flip(self::CAMPOS[$entidade])),
            'base_rev' => $baseRev,
            'apagar' => !empty($m['apagar']),
        ];
    }

    private function idValido(string $entidade, string $id): bool
    {
        if ($entidade === 'atividade') {
            return (bool) preg_match('/^\d{4}-\d{2}-\d{2}$/', $id);
        }
        return (bool) preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $id)
            || (bool) preg_match('/^[0-9a-f]{32}$/i', $id);
    }

    // Grava uma mudança normalizada. Devolve [rev gravada ou null, conflito ou null].
    // Chamada sempre dentro de transação; cada escrita pega seu rev no mesmo commit.
    private function gravar(array $m): array
    {
        $entidade = $m['entidade'];
        $linha = $this->buscar($entidade, $m['id']);

        if ($m['apagar']) {
            if ($linha === null) {
                throw new SyncErro('Item não encontrado.', 'nao_encontrado', 404);
            }
            $rev = $this->db->proximoRev();
            $agora = $this->db->agoraMs();
            $this->db->pdo()->prepare("UPDATE $entidade SET rev = ?, atualizado_em = ?, apagado_em = ? WHERE id = ?")
                ->execute([$rev, $agora, $agora, $m['id']]);
            return [$rev, null];
        }

        $campos = $m['campos'];
        $conflito = null;
        if ($linha !== null && $entidade === 'notas' && isset($campos['texto'])
            && $m['base_rev'] !== null && $m['base_rev'] < (int) $linha['rev']
            && $campos['texto'] !== $linha['texto']) {
            $conflito = $this->criarCopiaEmConflito($linha, $campos['texto']);
            unset($campos['texto']);
        }

        if ($linha === null) {
            if ($entidade === 'prints') {
                throw new SyncErro('Imagens são enviadas pelo upload, não pela sincronização.');
            }
            return [$this->inserir($entidade, $m['id'], $campos), $conflito];
        }
        if ($campos === []) {
            return [null, $conflito];
        }
        return [$this->atualizar($entidade, $m['id'], $campos), $conflito];
    }

    private function inserir(string $entidade, string $id, array $campos): int
    {
        $campos += self::PADROES[$entidade] ?? [];
        foreach (self::OBRIGATORIOS[$entidade] as $obrigatorio) {
            if (!array_key_exists($obrigatorio, $campos)) {
                throw new SyncErro("Campo obrigatório ausente: $obrigatorio.");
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

    private function atualizar(string $entidade, string $id, array $campos): int
    {
        $rev = $this->db->proximoRev();
        $agora = $this->db->agoraMs();
        $atribuicoes = implode(', ', array_map(fn($c) => "$c = ?", array_keys($campos)));
        $sql = "UPDATE $entidade SET $atribuicoes, rev = ?, atualizado_em = ? WHERE id = ?";
        $this->db->pdo()->prepare($sql)->execute([...array_values($campos), $rev, $agora, $id]);
        return $rev;
    }

    // Servidor mantém o texto dele; o texto enviado vira nota nova logo depois no mesmo assunto.
    private function criarCopiaEmConflito(array $original, string $textoEnviado): array
    {
        $novaId = self::uuidV4();
        $rev = $this->db->proximoRev();
        $agora = $this->db->agoraMs();
        $this->db->pdo()->prepare(
            'INSERT INTO notas (id, rev, criado_em, atualizado_em, assunto_id, texto, ordem) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )->execute([$novaId, $rev, $agora, $agora, $original['assunto_id'], 'Conflito: ' . $textoEnviado, (int) $original['ordem'] + 1]);
        return ['entidade' => 'notas', 'id' => $original['id'], 'nova_nota_id' => $novaId];
    }

    private function buscar(string $entidade, string $id): ?array
    {
        $st = $this->db->pdo()->prepare("SELECT * FROM $entidade WHERE id = ?");
        $st->execute([$id]);
        $linha = $st->fetch();
        return $linha === false ? null : $linha;
    }

    private static function uuidV4(): string
    {
        $b = random_bytes(16);
        $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
        $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
    }
}
