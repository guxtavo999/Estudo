<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/Ia/Revisao.php';
require_once __DIR__ . '/../../app/Ia/Cliente.php';
require_once __DIR__ . '/../../app/Ia/Fabrica.php';

const RV_MATERIA = '5f1c0000-0000-4000-8000-000000000001';

// Cliente falso: resposta é texto ou Throwable; guarda o que foi enviado.
final class RvFalsoIa implements \Ia\IaCliente
{
    public int $chamadas = 0;
    public array $imagensRecebidas = [];
    public ?string $ultimoPrompt = null;

    public function __construct(private $resposta)
    {
    }

    public function conversar(array $mensagens, array $imagens = [], bool $json = false, int $maxTokens = 1000, int $timeoutSeg = 30): string
    {
        $this->chamadas++;
        $this->imagensRecebidas = $imagens;
        $this->ultimoPrompt = $mensagens[0]['content'] ?? null;
        if ($this->resposta instanceof \Throwable) {
            throw $this->resposta;
        }
        return $this->resposta;
    }
}

function rvId(int $n): string
{
    return sprintf('%08d-0000-4000-8000-%012d', $n, $n);
}

// Banco com um assunto vivo (id 1) na matéria Programação.
function rvBanco(): \Db
{
    $db = testDb();
    $db->pdo()->prepare("INSERT INTO assuntos (id, rev, criado_em, atualizado_em, apagado_em, materia_id, titulo, etiquetas)
        VALUES (?, 9, 0, 0, NULL, ?, 'CSS', '[]')")->execute([rvId(1), RV_MATERIA]);
    return $db;
}

function rvNota(\Db $db, int $n, int $criadoEm, string $texto, ?int $apagadoEm = null): void
{
    $db->pdo()->prepare('INSERT INTO notas (id, rev, criado_em, atualizado_em, apagado_em, assunto_id, texto, ordem)
        VALUES (?, 1, ?, ?, ?, ?, ?, 0)')->execute([rvId($n), $criadoEm, $criadoEm, $apagadoEm, rvId(1), $texto]);
}

function rvPrint(\Db $db, int $n, string $transcricao, ?string $texto = null, int $criadoEm = 0): void
{
    $db->pdo()->prepare("INSERT INTO prints (id, rev, criado_em, atualizado_em, assunto_id, arquivo, ordem, texto_extraido, transcricao, tentativas)
        VALUES (?, 1, ?, ?, ?, 'x.jpg', 0, ?, ?, 0)")->execute([rvId($n), $criadoEm, $criadoEm, rvId(1), $texto, $transcricao]);
}

function rvCard(\Db $db, int $n, string $tipo, string $conteudo, int $criadoEm = 0): void
{
    $db->pdo()->prepare("INSERT INTO cards (id, rev, criado_em, atualizado_em, assunto_id, materia_id, tipo, conteudo, proxima_em, intervalo_dias, repeticoes)
        VALUES (?, 1, ?, ?, ?, ?, ?, ?, 0, 0, 0)")->execute([rvId($n), $criadoEm, $criadoEm, rvId(1), RV_MATERIA, $tipo, $conteudo]);
}

function rvCardsSalvos(\Db $db): array
{
    return $db->pdo()->query('SELECT * FROM cards WHERE apagado_em IS NULL ORDER BY id')->fetchAll();
}

// Resposta com 2 flashcards e 1 questão, todos válidos e distintos.
function rvRespostaBoa(): string
{
    return json_encode(['cards' => [
        ['tipo' => 'flashcard', 'frente' => 'O que é flex-wrap?', 'verso' => 'Quebra linhas nos flex items.'],
        ['tipo' => 'flashcard', 'frente' => 'O que é gap?', 'verso' => 'Espaço entre itens de grid e flex.'],
        ['tipo' => 'questao', 'enunciado' => 'Qual propriedade alinha no eixo principal?',
            'alternativas' => ['align-items', 'justify-content', 'float', 'z-index'], 'correta' => 1, 'explicacao' => 'justify-content alinha no eixo principal.'],
    ]], JSON_UNESCAPED_UNICODE);
}

teste('gerar salva cards válidos com agendamento inicial', function () {
    $db = rvBanco();
    rvNota($db, 1, 100, 'Flexbox alinha itens.');
    $antes = $db->agoraMs();
    $r = (new \Ia\Revisao($db, new RvFalsoIa(rvRespostaBoa())))->gerar(rvId(1));
    $salvos = rvCardsSalvos($db);
    igual(3, count($salvos), 'cards salvos');
    igual(3, count($r['cards']), 'cards na resposta');
    foreach ($salvos as $c) {
        igual(0, (int) $c['intervalo_dias']);
        igual(0, (int) $c['repeticoes']);
        igual(RV_MATERIA, $c['materia_id']);
        verdadeiro((int) $c['proxima_em'] >= $antes, 'proxima_em é agora');
        verdadeiro(\Ids::valido($c['id']), 'id UUID');
        igual(['notas' => 1, 'prints' => 0], json_decode($c['origem'], true));
    }
    igual(0, $r['printsPendentes']);
});

teste('JSON quebrado vira 502 sem cards', function () {
    $db = rvBanco();
    rvNota($db, 1, 100, 'Texto.');
    try {
        (new \Ia\Revisao($db, new RvFalsoIa('não é json')))->gerar(rvId(1));
        throw new \RuntimeException('não lançou');
    } catch (\HttpErro $e) {
        igual(502, $e->status);
        igual('A IA não devolveu cards válidos. Tente de novo.', $e->getMessage());
    }
    igual(0, count(rvCardsSalvos($db)));
});

teste('questão com 3 alternativas é descartada e as demais salvas', function () {
    $json = json_decode(rvRespostaBoa(), true);
    $json['cards'][2]['alternativas'] = ['a', 'b', 'c'];
    $validos = \Ia\Revisao::validar(json_encode($json));
    igual(2, count($validos));
    foreach ($validos as $v) {
        verdadeiro($v['tipo'] === 'flashcard', 'só flashcards restaram');
    }
});

teste('correta fora de 0-3 é descartada; correta como texto "2" é aceita', function () {
    $json = json_decode(rvRespostaBoa(), true);
    $json['cards'][2]['correta'] = 4;
    igual(2, count(\Ia\Revisao::validar(json_encode($json))));
    $json['cards'][2]['correta'] = '2';
    $validos = \Ia\Revisao::validar(json_encode($json));
    igual(3, count($validos));
    igual(2, $validos[2]['correta']);
});

teste('resposta com bloco think e cerca de código é aceita', function () {
    $envolvida = "<think>pensando</think>\n```json\n" . rvRespostaBoa() . "\n```";
    igual(3, count(\Ia\Revisao::validar($envolvida)));
});

teste('frente igual a card existente com acento diferente é descartada', function () {
    $db = rvBanco();
    rvNota($db, 1, 100, 'Texto.');
    rvCard($db, 50, 'flashcard', json_encode(['frente' => 'Qual é a função?', 'verso' => 'x'], JSON_UNESCAPED_UNICODE));
    $json = json_decode(rvRespostaBoa(), true);
    $json['cards'][0]['frente'] = 'QUAL E A FUNCAO?';
    $r = (new \Ia\Revisao($db, new RvFalsoIa(json_encode($json))))->gerar(rvId(1));
    igual(2, count($r['cards']));
});

teste('IaLimite diário vira 429 com a mensagem exata', function () {
    $db = rvBanco();
    rvNota($db, 1, 100, 'Texto.');
    try {
        (new \Ia\Revisao($db, new RvFalsoIa(new \Ia\IaLimite(true))))->gerar(rvId(1));
        throw new \RuntimeException('não lançou');
    } catch (\HttpErro $e) {
        igual(429, $e->status);
        igual('A IA atingiu o limite de hoje. Tente amanhã ou gere menos cards.', $e->getMessage());
    }
});

teste('IaLimite por minuto vira 429 com a mensagem exata', function () {
    $db = rvBanco();
    rvNota($db, 1, 100, 'Texto.');
    try {
        (new \Ia\Revisao($db, new RvFalsoIa(new \Ia\IaLimite(false, 5))))->gerar(rvId(1));
        throw new \RuntimeException('não lançou');
    } catch (\HttpErro $e) {
        igual(429, $e->status);
        igual('A IA está ocupada. Tente de novo em um minuto.', $e->getMessage());
    }
});

teste('prints pendentes são contadas e nenhuma imagem vai para a IA', function () {
    $db = rvBanco();
    rvNota($db, 1, 100, 'Texto.');
    rvPrint($db, 10, 'pendente');
    rvPrint($db, 11, 'pendente');
    $ia = new RvFalsoIa(rvRespostaBoa());
    $r = (new \Ia\Revisao($db, $ia))->gerar(rvId(1));
    igual(2, $r['printsPendentes']);
    igual([], $ia->imagensRecebidas);
});

teste('prints transcritas entram no prompt e origem conta as prints', function () {
    $db = rvBanco();
    rvNota($db, 1, 100, 'Texto da nota.');
    rvPrint($db, 10, 'feita', 'TEXTO_DA_PRINT_XYZ', 50);
    $ia = new RvFalsoIa(rvRespostaBoa());
    (new \Ia\Revisao($db, $ia))->gerar(rvId(1));
    verdadeiro(str_contains($ia->ultimoPrompt, 'TEXTO_DA_PRINT_XYZ'), 'print no prompt');
    igual(['notas' => 1, 'prints' => 1], json_decode(rvCardsSalvos($db)[0]['origem'], true));
});

teste('assunto enorme cabe no orçamento e mantém a nota mais recente', function () {
    $db = rvBanco();
    for ($i = 1; $i <= 60; $i++) {
        rvNota($db, $i, $i * 10, str_repeat('n', 999) . "[$i]");
    }
    for ($i = 1; $i <= 30; $i++) {
        rvPrint($db, 100 + $i, 'feita', str_repeat('p', 1999), $i);
    }
    $prompt = (new \Ia\Revisao($db, new RvFalsoIa(rvRespostaBoa())))->montarPrompt(rvId(1));
    verdadeiro(strlen($prompt) <= 18000 + strlen(\Ia\Revisao::INSTRUCOES), 'orçamento: ' . strlen($prompt));
    verdadeiro(str_contains($prompt, '[60]'), 'nota mais recente presente');
});

teste('assunto sem notas nem prints lidas vira 400 e não chama a IA', function () {
    $db = rvBanco();
    rvNota($db, 1, 100, '   ');
    rvPrint($db, 10, 'pendente');
    $ia = new RvFalsoIa(rvRespostaBoa());
    try {
        (new \Ia\Revisao($db, $ia))->gerar(rvId(1));
        throw new \RuntimeException('não lançou');
    } catch (\HttpErro $e) {
        igual(400, $e->status);
        igual('sem_conteudo', $e->codigo);
    }
    igual(0, $ia->chamadas);
});

teste('assunto inexistente vira 404', function () {
    $db = rvBanco();
    try {
        (new \Ia\Revisao($db, new RvFalsoIa(rvRespostaBoa())))->gerar(rvId(99));
        throw new \RuntimeException('não lançou');
    } catch (\HttpErro $e) {
        igual(404, $e->status);
    }
});

teste('fabrica devolve null sem GROQ_KEY', function () {
    igual(null, \Ia\Fabrica::roteador([], rvBanco()));
});

teste('rota sem GROQ_KEY vira 503 com a mensagem exata e não crasha', function () {
    try {
        \Ia\Revisao::pelaRota([], rvBanco(), rvId(1));
        throw new \RuntimeException('não lançou');
    } catch (\HttpErro $e) {
        igual(503, $e->status);
        igual('ia_sem_config', $e->codigo);
        igual('A IA ainda não foi configurada.', $e->getMessage());
    }
});

teste('rota com id inválido vira 400', function () {
    try {
        \Ia\Revisao::pelaRota(['GROQ_KEY' => 'x'], rvBanco(), 'nao-e-id');
        throw new \RuntimeException('não lançou');
    } catch (\HttpErro $e) {
        igual(400, $e->status);
    }
});

teste('card com a mesma frente gravado entre a chamada da IA e a gravação não duplica', function () {
    $db = rvBanco();
    rvNota($db, 1, 100, 'Texto.');
    // Simula um pedido paralelo: a IA responde depois que outro pedido já gravou a mesma frente.
    $ia = new class ($db) implements \Ia\IaCliente {
        public function __construct(private \Db $db)
        {
        }
        public function conversar(array $mensagens, array $imagens = [], bool $json = false, int $maxTokens = 1000, int $timeoutSeg = 30): string
        {
            rvCard($this->db, 77, 'flashcard', json_encode(['frente' => 'O que é flex-wrap?', 'verso' => 'x'], JSON_UNESCAPED_UNICODE), 5);
            return rvRespostaBoa();
        }
    };
    $r = (new \Ia\Revisao($db, $ia))->gerar(rvId(1));
    igual(2, count($r['cards']), 'a frente repetida não é gravada');
    igual(3, count(rvCardsSalvos($db)), 'um existente + duas novas');
});

teste('orcamento de tokens por minuto estourado: nao chama a IA e vira 429 ocupada', function () {
    $db = rvBanco();
    rvNota($db, 1, 100, 'Texto.');
    $ia = new RvFalsoIa(rvRespostaBoa());
    try {
        (new \Ia\Revisao($db, $ia, 100, fn() => 1800000000000))->gerar(rvId(1));
        throw new \RuntimeException('não lançou');
    } catch (\HttpErro $e) {
        igual(429, $e->status);
        igual('A IA está ocupada. Tente de novo em um minuto.', $e->getMessage());
    }
    igual(0, $ia->chamadas, 'a IA nao deve ser chamada');
});

teste('geracao registra no orcamento do minuto a estimativa (prompt/4 + 1500) apos a chamada', function () {
    $db = rvBanco();
    rvNota($db, 1, 100, 'Texto.');
    $ia = new RvFalsoIa(rvRespostaBoa());
    (new \Ia\Revisao($db, $ia, 100000, fn() => 1800000000000))->gerar(rvId(1));
    $esperado = (int) ceil(strlen($ia->ultimoPrompt) / 4) + 1500;
    $gasto = (int) $db->pdo()->query('SELECT tokens FROM uso_ia_minuto')->fetchColumn();
    igual($esperado, $gasto);
});
