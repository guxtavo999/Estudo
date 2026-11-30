<?php
// Roteador do servidor local: php -S localhost:8080 -t public tools/serve.php
// /api/* vai para public/api/index.php; o resto é servido como estático pelo próprio servidor.
declare(strict_types=1);

$publico = realpath(__DIR__ . '/../public');
$caminho = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';

if ($caminho === '/api' || str_starts_with($caminho, '/api/')) {
    $api = $publico . '/api/index.php';
    if (is_file($api)) {
        require $api;
        return true;
    }
    http_response_code(404);
    header('Content-Type: application/json; charset=utf-8');
    echo '{"erro":{"codigo":"NAO_ENCONTRADO","mensagem":"API nao implantada"}}';
    return true;
}

return false;
