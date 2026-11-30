<?php
declare(strict_types=1);

teste('proximoRev devolve 4, 5, 6 apos o seed (rev 1..3 ja consumidos)', function () {
    $db = testDb();
    igual(4, $db->proximoRev());
    igual(5, $db->proximoRev());
    igual(6, $db->proximoRev());
});

teste('transacao desfaz tudo se a funcao lancar', function () {
    $db = testDb();
    lanca(RuntimeException::class, function () use ($db) {
        $db->transacao(function () use ($db) {
            $db->proximoRev();
            throw new RuntimeException('falha');
        });
    });
    igual(4, $db->proximoRev(), 'contador deve ter voltado');
});

teste('transacao devolve o resultado da funcao', function () {
    $db = testDb();
    igual(42, $db->transacao(fn() => 42));
});

teste('schema seed: materias padrao em ordem', function () {
    $db = testDb();
    $nomes = $db->pdo()->query('SELECT nome FROM materias ORDER BY ordem')->fetchAll(PDO::FETCH_COLUMN);
    igual(['Programação', 'Prospecção', 'Inglês'], $nomes);
});

teste('agoraMs devolve epoch em milissegundos', function () {
    $db = testDb();
    $agora = (int) round(microtime(true) * 1000);
    verdadeiro(abs($db->agoraMs() - $agora) < 5000, 'agoraMs fora de faixa');
});

teste('proximoRev lanca erro se a linha do contador sumiu', function () {
    $db = testDb();
    $db->pdo()->exec('DELETE FROM contador');
    lanca(RuntimeException::class, fn() => $db->proximoRev());
});

teste('conectar sqlite em arquivo novo aplica o schema e semeia as materias', function () {
    $arquivo = sys_get_temp_dir() . '/estudos_teste_' . bin2hex(random_bytes(6)) . '.sqlite';
    try {
        $db = Db::conectar(['DB_DRIVER' => 'sqlite', 'DB_ARQUIVO' => $arquivo]);
        $nomes = $db->pdo()->query('SELECT nome FROM materias ORDER BY ordem')->fetchAll(PDO::FETCH_COLUMN);
        igual(['Programação', 'Prospecção', 'Inglês'], $nomes);
        igual(4, $db->proximoRev());
    } finally {
        @unlink($arquivo);
    }
});

teste('conectar sqlite reaproveita arquivo existente sem reaplicar o schema', function () {
    $arquivo = sys_get_temp_dir() . '/estudos_teste_' . bin2hex(random_bytes(6)) . '.sqlite';
    try {
        $db = Db::conectar(['DB_DRIVER' => 'sqlite', 'DB_ARQUIVO' => $arquivo]);
        $db->proximoRev();
        unset($db);
        $db2 = Db::conectar(['DB_DRIVER' => 'sqlite', 'DB_ARQUIVO' => $arquivo]);
        igual(5, $db2->proximoRev(), 'contador deve continuar, nao reiniciar');
    } finally {
        @unlink($arquivo);
    }
});
