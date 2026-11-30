<?php
declare(strict_types=1);

function responder(array $dados, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($dados, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function erro(string $mensagem, string $codigo, int $status): never
{
    responder(['ok' => false, 'erro' => $mensagem, 'codigo' => $codigo], $status);
}

// config.php é opcional nesta fase (testes rodam sem ele). Caminho sobrescrevível por ESTUDOS_CONFIG.
$caminhoConfig = getenv('ESTUDOS_CONFIG') ?: __DIR__ . '/config.php';
$config = is_file($caminhoConfig) ? require $caminhoConfig : [];
