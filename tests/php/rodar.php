<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/bootstrap.php';
require_once __DIR__ . '/../../app/Db.php';

final class FalhaDeTeste extends RuntimeException {}

// Banco SQLite em memória, com o schema aplicado. Nova instância a cada chamada.
function testDb(): Db
{
    $pdo = new PDO('sqlite::memory:', null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('PRAGMA foreign_keys = ON');
    Db::aplicarSchema($pdo, file_get_contents(__DIR__ . '/../../app/schema.sql'));
    return new Db($pdo);
}

$GLOBALS['__casos'] = [];

function teste(string $nome, callable $fn): void
{
    $GLOBALS['__casos'][] = [$nome, $fn];
}

function igual($esperado, $obtido, string $msg = ''): void
{
    if ($esperado !== $obtido) {
        $prefixo = $msg === '' ? '' : $msg . ': ';
        throw new FalhaDeTeste($prefixo . 'esperado ' . var_export($esperado, true) . ', obtido ' . var_export($obtido, true));
    }
}

function verdadeiro(bool $v, string $msg = ''): void
{
    if (!$v) {
        throw new FalhaDeTeste($msg === '' ? 'esperado verdadeiro' : $msg);
    }
}

function lanca(string $classe, callable $fn): void
{
    try {
        $fn();
    } catch (Throwable $e) {
        if ($e instanceof $classe) {
            return;
        }
        throw new FalhaDeTeste("esperado lancar $classe, lancou " . get_class($e) . ': ' . $e->getMessage());
    }
    throw new FalhaDeTeste("esperado lancar $classe, nada foi lancado");
}

(function (): void {
    foreach (glob(__DIR__ . '/*Teste.php') as $arquivo) {
        require $arquivo;
    }
})();

$passou = 0;
$falhou = 0;
foreach ($GLOBALS['__casos'] as [$nome, $fn]) {
    try {
        $fn();
        $passou++;
        echo "  ok     $nome\n";
    } catch (Throwable $e) {
        $falhou++;
        echo "  FALHOU $nome: " . $e->getMessage() . "\n";
    }
}

echo "\n$passou passou, $falhou falhou\n";
exit($falhou > 0 ? 1 : 0);
