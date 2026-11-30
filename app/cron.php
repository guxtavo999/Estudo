<?php
declare(strict_types=1);

// Transcrição das prints pelo cron (a cada minuto). Único lugar que chama a IA.
// Uso: php app/cron.php   (a hospedagem chama pelo hPanel)

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/Db.php';
require_once __DIR__ . '/Ia/Transcricao.php';
require_once __DIR__ . '/Ia/Roteador.php';
require_once __DIR__ . '/Ia/Groq.php';
require_once __DIR__ . '/Ia/Gemini.php';

const CRON_SEGUNDOS = 50;

$dados = __DIR__ . '/dados';
if (!is_dir($dados)) {
    mkdir($dados, 0775, true);
}

// Não roda duas vezes ao mesmo tempo: se outra rodada segura o lock, sai em silêncio.
$trava = fopen($dados . '/cron.lock', 'c');
if ($trava === false || !flock($trava, LOCK_EX | LOCK_NB)) {
    exit(0);
}

if (empty($config['GROQ_KEY'])) {
    fwrite(STDERR, "GROQ_KEY ausente em app/config.php.\n");
    exit(1);
}

$db = Db::conectar($config);
$groq = new Ia\Groq($config['GROQ_KEY'], $config['GROQ_MODELO'] ?? 'qwen/qwen3.8-27b');
$gemini = empty($config['GEMINI_KEY'])
    ? null
    : new Ia\Gemini($config['GEMINI_KEY'], $config['GEMINI_MODELO'] ?? 'gemini-2.5-flash');
$roteador = new Ia\Roteador($db, $groq, $gemini, (int) ($config['IA_LIMITE_DIA'] ?? 900), (int) ($config['IA_TOKENS_MIN'] ?? 6000));
$pastaPrints = $config['PASTA_PRINTS'] ?? $dados . '/prints';

$transcricao = new Ia\Transcricao($db, $roteador, $pastaPrints, (int) ($config['IA_TOKENS_MIN'] ?? 6000), null, null, $gemini !== null);
$resultado = $transcricao->processar(CRON_SEGUNDOS);

echo json_encode($resultado, JSON_UNESCAPED_UNICODE) . "\n";
flock($trava, LOCK_UN);
fclose($trava);
