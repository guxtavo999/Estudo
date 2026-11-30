<?php
declare(strict_types=1);

final class Db
{
    private PDO $pdo;

    public function __construct(PDO $pdo)
    {
        $this->pdo = $pdo;
    }

    // DB_DRIVER => 'sqlite' + DB_ARQUIVO => caminho: só para desenvolvimento local, sem MySQL.
    // Se o arquivo ainda não existe (ou está vazio), aplica o schema. MySQL continua o padrão.
    public static function conectar(array $config): Db
    {
        if (($config['DB_DRIVER'] ?? 'mysql') === 'sqlite') {
            $arquivo = $config['DB_ARQUIVO'] ?? '';
            if ($arquivo === '') {
                throw new RuntimeException('DB_ARQUIVO é obrigatório com DB_DRIVER sqlite.');
            }
            $novo = !is_file($arquivo) || filesize($arquivo) === 0;
            $pdo = new PDO('sqlite:' . $arquivo, null, null, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            ]);
            $pdo->exec('PRAGMA foreign_keys = ON');
            if ($novo) {
                self::aplicarSchema($pdo, file_get_contents(__DIR__ . '/schema.sql'));
            }
            return new Db($pdo);
        }
        $b = $config['banco'];
        $dsn = "mysql:host={$b['host']};dbname={$b['nome']};charset=utf8mb4";
        $pdo = new PDO($dsn, $b['usuario'], $b['senha'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        return new Db($pdo);
    }

    public function pdo(): PDO
    {
        return $this->pdo;
    }

    public function transacao(callable $fn): mixed
    {
        $this->pdo->beginTransaction();
        try {
            $resultado = $fn();
            $this->pdo->commit();
            return $resultado;
        } catch (Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    // Incrementa o contador e devolve o novo valor. Faz parte da transação que grava o registro.
    // Chamada fora de transação, roda sozinha em uma.
    public function proximoRev(): int
    {
        if ($this->pdo->inTransaction()) {
            return $this->lerProximoRev();
        }
        return $this->transacao(fn() => $this->lerProximoRev());
    }

    public function agoraMs(): int
    {
        return (int) round(microtime(true) * 1000);
    }

    private function lerProximoRev(): int
    {
        $this->pdo->exec('UPDATE contador SET valor = valor + 1 WHERE id = 1');
        $st = $this->pdo->query('SELECT valor FROM contador WHERE id = 1');
        $valor = $st->fetchColumn();
        if ($valor === false) {
            throw new RuntimeException('Contador de revisões ausente (tabela contador sem linha id = 1).');
        }
        return (int) $valor;
    }

    // Aplica o schema comando a comando. Remove comentários "--" de linha e divide por ";".
    public static function aplicarSchema(PDO $pdo, string $sql): void
    {
        $semComentarios = preg_replace('/^\s*--.*$/m', '', $sql);
        foreach (explode(';', $semComentarios) as $comando) {
            $comando = trim($comando);
            if ($comando !== '') {
                $pdo->exec($comando);
            }
        }
    }
}
