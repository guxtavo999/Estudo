<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/Ia/Transcricao.php';
require_once __DIR__ . '/../../app/Ia/Roteador.php';
require_once __DIR__ . '/../../app/Ia/Groq.php';

const TR_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TR_PASTA = '/tmp/estudos-ia-teste';
const TR_AGORA = 1800000000000; // múltiplo exato de 60 s: início de um minuto

// Cliente falso: resposta é um texto, um Throwable (lançado) ou um callable(n) que decide pela chamada n.
final class TrFalsoIa implements \Ia\IaCliente
{
    public int $chamadas = 0;
    public ?int $ultimoTimeout = null;
    /** @var callable|null executado a cada chamada (ex.: avançar o relógio falso) */
    public $aoChamar = null;

    public function __construct(private $resposta)
    {
    }

    public function conversar(array $mensagens, array $imagens = [], bool $json = false, int $maxTokens = 1000, int $timeoutSeg = 30): string
    {
        $this->chamadas++;
        $this->ultimoTimeout = $timeoutSeg;
        if ($this->aoChamar !== null) {
            ($this->aoChamar)($this->chamadas);
        }
        $r = is_callable($this->resposta) ? ($this->resposta)($this->chamadas) : $this->resposta;
        if ($r instanceof \Throwable) {
            throw $r;
        }
        return $r;
    }
}

// Relógio falso em ms; dormir() avança o relógio se $avanca for true.
function trRelogio(int &$agora, bool $avanca = false): array
{
    return [
        // function com use por referência: arrow fn copiaria o valor e o relógio nunca avançaria.
        function () use (&$agora): int {
            return $agora;
        },
        function (int $ms) use (&$agora, $avanca): void {
            if ($avanca) {
                $agora += $ms;
            }
        },
    ];
}

function trBanco(): \Db
{
    $db = testDb();
    $db->pdo()->exec("INSERT INTO assuntos (id, rev, criado_em, atualizado_em, apagado_em, materia_id, titulo, etiquetas)
        VALUES ('55555555-5555-4555-8555-555555555555', 9, 0, 0, NULL, '5f1c0000-0000-4000-8000-000000000001', 'A', '[]')");
    return $db;
}

// Cria a linha; com $comArquivo, grava também o arquivo da print em TR_PASTA (o caminho é checado antes da IA).
function trPrint(\Db $db, string $id, int $criadoEm = 0, bool $comArquivo = true): void
{
    if ($comArquivo) {
        if (!is_dir(TR_PASTA)) {
            mkdir(TR_PASTA, 0777, true);
        }
        file_put_contents(TR_PASTA . '/' . $id . '.jpg', 'imagem-falsa');
    }
    $db->pdo()->prepare("INSERT INTO prints (id, rev, criado_em, atualizado_em, assunto_id, arquivo, ordem, transcricao, tentativas)
        VALUES (?, 5, ?, ?, '55555555-5555-4555-8555-555555555555', ?, 0, 'pendente', 0)")
        ->execute([$id, $criadoEm, $criadoEm, $id . '.jpg']);
}

function trLinha(\Db $db, string $id): array
{
    $st = $db->pdo()->prepare('SELECT * FROM prints WHERE id = ?');
    $st->execute([$id]);
    return $st->fetch();
}

function trTranscricao(\Db $db, \Ia\IaCliente $ia, int $tokensMin = 100000, ?int &$agora = null): \Ia\Transcricao
{
    $agora ??= TR_AGORA;
    [$relogio, $dormir] = trRelogio($agora);
    return new \Ia\Transcricao($db, $ia, TR_PASTA, $tokensMin, $relogio, $dormir);
}

teste('transcricao: print pendente vira feita com o texto e rev maior', function () {
    $db = trBanco();
    trPrint($db, TR_ID);
    $antes = (int) $db->pdo()->query('SELECT valor FROM contador WHERE id = 1')->fetchColumn();
    $agora = TR_AGORA;
    $t = trTranscricao($db, new TrFalsoIa('def soma(a, b): return a + b'), 100000, $agora);
    $r = $t->processar(50);
    $l = trLinha($db, TR_ID);
    igual(1, $r['feitas'], 'feitas');
    igual('feita', $l['transcricao']);
    igual('def soma(a, b): return a + b', $l['texto_extraido']);
    verdadeiro((int) $l['rev'] > $antes, 'rev deve crescer');
});

teste('transcricao: IaErro tres vezes vira falhou', function () {
    $db = trBanco();
    trPrint($db, TR_ID);
    $agora = TR_AGORA;
    $t = trTranscricao($db, new TrFalsoIa(new \Ia\IaErro('falha')), 100000, $agora);
    for ($i = 0; $i < 3; $i++) {
        try {
            $t->transcreverUma(TR_ID);
        } catch (\Ia\IaErro) {
        }
    }
    $l = trLinha($db, TR_ID);
    igual('falhou', $l['transcricao']);
    igual(3, (int) $l['tentativas']);
});

teste('transcricao: IaLimite por minuto na 2a para o lote, sem contar tentativa, e a proxima rodada retoma', function () {
    $db = trBanco();
    trPrint($db, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 1);
    trPrint($db, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002', 2);
    trPrint($db, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000003', 3);
    $ia = new TrFalsoIa(function (int $n) {
        if ($n === 2) {
            return new \Ia\IaLimite(false, 10);
        }
        return 'texto';
    });
    $agora = TR_AGORA;
    $t = trTranscricao($db, $ia, 100000, $agora);
    $r = $t->processar(50);
    igual(1, $r['feitas'], 'feitas na 1a rodada');
    igual('minuto', $r['parouPorLimite']);
    igual('pendente', trLinha($db, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002')['transcricao']);
    igual(0, (int) trLinha($db, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002')['tentativas']);
    $r2 = $t->processar(50);
    igual(2, $r2['feitas'], 'feitas na 2a rodada');
    igual('feita', trLinha($db, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000003')['transcricao']);
});

teste('transcricao: IaLimite diario para a rodada; rodada do mesmo dia nao chama a IA', function () {
    $db = trBanco();
    trPrint($db, TR_ID);
    $ia = new TrFalsoIa(new \Ia\IaLimite(true, 0));
    $agora = TR_AGORA;
    $t = trTranscricao($db, $ia, 100000, $agora);
    $r = $t->processar(50);
    igual('diario', $r['parouPorLimite']);
    igual(1, $ia->chamadas, 'primeira rodada chama uma vez');
    $r2 = $t->processar(50);
    igual('diario', $r2['parouPorLimite'], 'segunda rodada no mesmo dia');
    igual(1, $ia->chamadas, 'segunda rodada nao chama a IA');
    igual('pendente', trLinha($db, TR_ID)['transcricao']);
});

teste('transcricao: orcamento de 6000 tokens por minuto com relogio parado transcreve no maximo 1', function () {
    $db = trBanco();
    for ($i = 1; $i <= 5; $i++) {
        trPrint($db, 'aaaaaaaa-aaaa-4aaa-8aaa-00000000000' . $i, $i);
    }
    $ia = new TrFalsoIa('texto');
    $agora = TR_AGORA;
    $t = trTranscricao($db, $ia, 6000, $agora);
    $r = $t->processar(50);
    verdadeiro($r['feitas'] <= 1, 'no maximo 1, obtido ' . $r['feitas']);
    igual($r['feitas'], $ia->chamadas);
});

teste('roteador: sem Gemini relanca IaLimite do Groq', function () {
    $db = trBanco();
    $r = new \Ia\Roteador($db, new TrFalsoIa(new \Ia\IaLimite(false, 5)), null, 900, 6000, fn() => TR_AGORA);
    lanca(\Ia\IaLimite::class, fn() => $r->conversar([['role' => 'user', 'content' => 'x']]));
});

teste('roteador: com Gemini usa o Gemini quando o Groq falha', function () {
    $db = trBanco();
    $gemini = new TrFalsoIa('pelo gemini');
    $r = new \Ia\Roteador($db, new TrFalsoIa(new \Ia\IaErro('x')), $gemini, 900, 6000, fn() => TR_AGORA);
    igual('pelo gemini', $r->conversar([['role' => 'user', 'content' => 'x']]));
    igual(1, $gemini->chamadas);
});

teste('roteador: IA_LIMITE_DIA=2 bloqueia o 3o pedido do dia sem chamar a IA', function () {
    $db = trBanco();
    $groq = new TrFalsoIa('ok');
    $r = new \Ia\Roteador($db, $groq, null, 2, 6000, fn() => TR_AGORA);
    $r->conversar([['role' => 'user', 'content' => 'a']]);
    $r->conversar([['role' => 'user', 'content' => 'b']]);
    lanca(\Ia\IaLimite::class, fn() => $r->conversar([['role' => 'user', 'content' => 'c']]));
    igual(2, $groq->chamadas, 'o 3o pedido nao chama o cliente');
});

teste('groq: 429 com retry-after alto ou contador diario zerado e diario; senao por minuto', function () {
    igual(true, \Ia\Groq::limite(['retry-after' => '200'])->diario);
    igual(true, \Ia\Groq::limite(['x-ratelimit-remaining-requests' => '0'])->diario);
    igual(false, \Ia\Groq::limite(['retry-after' => '20', 'x-ratelimit-remaining-requests' => '5'])->diario);
});

teste('roteador: limite diario bloqueia tambem o Gemini (3o pedido nao chega a nenhum provedor)', function () {
    $db = trBanco();
    $groq = new TrFalsoIa('ok');
    $gemini = new TrFalsoIa('gemini');
    $r = new \Ia\Roteador($db, $groq, $gemini, 2, 6000, fn() => TR_AGORA);
    $r->conversar([['role' => 'user', 'content' => 'a']]);
    $r->conversar([['role' => 'user', 'content' => 'b']]);
    lanca(\Ia\IaLimite::class, fn() => $r->conversar([['role' => 'user', 'content' => 'c']]));
    igual(2, $groq->chamadas, 'groq so nos dois primeiros');
    igual(0, $gemini->chamadas, 'gemini nunca chamado apos o limite');
});

teste('roteador: Groq esgotado no dia pula o Groq e usa o Gemini', function () {
    $db = trBanco();
    $dia = gmdate('Y-m-d', intdiv(TR_AGORA, 1000));
    $db->pdo()->prepare('INSERT INTO uso_ia (dia, pedidos, esgotado) VALUES (?, 0, 1)')->execute([$dia]);
    $groq = new TrFalsoIa('groq');
    $gemini = new TrFalsoIa('gemini');
    $r = new \Ia\Roteador($db, $groq, $gemini, 900, 6000, fn() => TR_AGORA);
    igual('gemini', $r->conversar([['role' => 'user', 'content' => 'x']]));
    igual(0, $groq->chamadas, 'groq nao chamado');
});

teste('transcricao: Groq esgotado sem Gemini para o dia sem chamar a IA', function () {
    $db = trBanco();
    trPrint($db, TR_ID);
    $dia = gmdate('Y-m-d', intdiv(TR_AGORA, 1000));
    $db->pdo()->prepare('INSERT INTO uso_ia (dia, pedidos, esgotado) VALUES (?, 0, 1)')->execute([$dia]);
    $ia = new TrFalsoIa('texto');
    $agora = TR_AGORA;
    $t = trTranscricao($db, $ia, 100000, $agora);
    igual('diario', $t->processar(50)['parouPorLimite']);
    igual(0, $ia->chamadas);
});

teste('transcricao: Groq esgotado com Gemini continua transcrevendo', function () {
    $db = trBanco();
    trPrint($db, TR_ID);
    $dia = gmdate('Y-m-d', intdiv(TR_AGORA, 1000));
    $db->pdo()->prepare('INSERT INTO uso_ia (dia, pedidos, esgotado) VALUES (?, 0, 1)')->execute([$dia]);
    $ia = new TrFalsoIa('texto');
    $agora = TR_AGORA;
    [$relogio, $dormir] = trRelogio($agora);
    $t = new \Ia\Transcricao($db, $ia, TR_PASTA, 100000, $relogio, $dormir, true);
    $r = $t->processar(50);
    igual(1, $r['feitas']);
    igual(null, $r['parouPorLimite']);
});

teste('transcricao: timeout da requisicao e min(30, tempo restante)', function () {
    $db = trBanco();
    trPrint($db, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000011', 1);
    $agora = TR_AGORA;
    $ia = new TrFalsoIa('texto');
    [$relogio, $dormir] = trRelogio($agora);
    $t = new \Ia\Transcricao($db, $ia, TR_PASTA, 100000, $relogio, $dormir);
    $t->processar(20);
    igual(20, $ia->ultimoTimeout, 'restante 20 s');
    trPrint($db, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000012', 2);
    $t->processar(120);
    igual(30, $ia->ultimoTimeout, 'teto de 30 s');
});

teste('transcricao: nao comeca print com menos de 10 s restantes', function () {
    $db = trBanco();
    trPrint($db, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000021', 1);
    trPrint($db, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000022', 2);
    $agora = TR_AGORA;
    [$relogio, $dormir] = trRelogio($agora);
    $ia = new TrFalsoIa('texto');
    $ia->aoChamar = function () use (&$agora) {
        $agora += 35000;
    };
    $t = new \Ia\Transcricao($db, $ia, TR_PASTA, 100000, $relogio, $dormir);
    $r = $t->processar(40);
    igual(1, $ia->chamadas, 'segunda print nao comeca com 5 s restantes');
    igual(1, $r['feitas']);
    igual('pendente', trLinha($db, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000022')['transcricao']);
});

teste('transcricao: arquivo da print ausente vira falhou sem chamar a IA', function () {
    $db = trBanco();
    trPrint($db, 'aaaaaaaa-aaaa-4aaa-8aaa-0000000000ff', 1, false);
    $ia = new TrFalsoIa('texto');
    $t = trTranscricao($db, $ia);
    $r = $t->processar(50);
    igual(0, $ia->chamadas, 'sem chamada a IA');
    igual('falhou', trLinha($db, 'aaaaaaaa-aaaa-4aaa-8aaa-0000000000ff')['transcricao']);
    igual(1, $r['falhas']);
});

teste('roteador: Gemini recebe so o tempo restante apos Groq gastar 20 s de 30', function () {
    $db = trBanco();
    $agora = TR_AGORA;
    $groq = new TrFalsoIa(new \Ia\IaErro('falha'));
    $groq->aoChamar = function () use (&$agora) {
        $agora += 20000;
    };
    $gemini = new TrFalsoIa('gemini');
    $r = new \Ia\Roteador($db, $groq, $gemini, 900, 6000, function () use (&$agora): int {
        return $agora;
    });
    igual('gemini', $r->conversar([['role' => 'user', 'content' => 'x']], [], false, 1000, 30));
    igual(10, $gemini->ultimoTimeout, 'Gemini recebe 10 s, nao 30');
});

teste('roteador: sem 5 s de orcamento restante, relanca a falha do Groq sem chamar o Gemini', function () {
    $db = trBanco();
    $agora = TR_AGORA;
    $groq = new TrFalsoIa(new \Ia\IaErro('falha'));
    $groq->aoChamar = function () use (&$agora) {
        $agora += 27000;
    };
    $gemini = new TrFalsoIa('gemini');
    $r = new \Ia\Roteador($db, $groq, $gemini, 900, 6000, function () use (&$agora): int {
        return $agora;
    });
    lanca(\Ia\IaErro::class, fn() => $r->conversar([['role' => 'user', 'content' => 'x']], [], false, 1000, 30));
    igual(0, $gemini->chamadas, 'gemini nao chamado');
});

teste('roteador: contadores em texto (driver MySQL) sao lidos como int', function () {
    igual(['pedidos' => 3, 'esgotado' => 1], \Ia\Roteador::usoDe(['pedidos' => '3', 'esgotado' => '1']));
    igual(['pedidos' => 0, 'esgotado' => 0], \Ia\Roteador::usoDe(['pedidos' => '0', 'esgotado' => '0']));
});
