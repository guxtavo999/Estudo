<?php
declare(strict_types=1);

// Instalação e migração do banco pela linha de comando. Seguro para rodar de novo.
// Uso: php app/instalar.php
// Cria o esquema se o banco estiver vazio; senão aplica só as migrações que faltam.

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/Db.php';
require_once __DIR__ . '/ConfiguracaoBanco.php';
require_once __DIR__ . '/Instalador.php';

if (!ConfiguracaoBanco::bancoConfigurado($config)) {
    fwrite(STDERR, "Banco não configurado em app/config.php (bloco 'banco' ou DB_DRIVER sqlite).\n");
    exit(1);
}

try {
    $db = Db::conectar($config);
    $pdo = $db->pdo();
    $pastaDados = __DIR__ . '/dados';
    $schema = file_get_contents(__DIR__ . '/schema.sql');

    $resultado = Instalador::instalar($pdo, $schema, $pastaDados);

    switch ($resultado['resultado']) {
        case Instalador::CRIADO:
            echo "Banco criado. Esquema aplicado e instalação travada (app/dados/instalado.lock).\n";
            break;
        case Instalador::MIGRADO:
            if ($resultado['migracoes'] === []) {
                echo "Banco já está atualizado. Nada a fazer.\n";
            } else {
                foreach ($resultado['migracoes'] as $m) {
                    echo "Migração aplicada: $m\n";
                }
            }
            break;
    }
    if (Instalador::driver($pdo) === 'mysql') {
        echo 'Charset utf8mb4 do banco: ' . (Instalador::tentarCharsetDoBanco($pdo) ? 'definido.' : 'não alterado (a hospedagem pode não permitir; as tabelas já são utf8mb4).') . "\n";
    }
    if (!Instalador::travado($pastaDados)) {
        Instalador::travar($pastaDados);
    }
} catch (Throwable $e) {
    // Mensagens do PDO trazem usuário e host do banco: não são impressas. Só classe e SQLSTATE vão ao log.
    error_log('Instalação falhou: ' . Instalador::diagnostico($e));
    fwrite(STDERR, "Falha na instalação. Confira o banco em app/config.php e rode de novo. Detalhes gravados no log de erros do servidor.\n");
    exit(1);
}
