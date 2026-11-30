<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/Prints.php';
require_once __DIR__ . '/../../app/Sync.php';

const PRINT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PRINT_ID_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PRINT_MATERIA = '44444444-4444-4444-8444-444444444444';
const PRINT_ASSUNTO = '55555555-5555-4555-8555-555555555555';
const FIXTURE_JPG = __DIR__ . '/fixtures/mini.jpg';
const FIXTURE_FALSO = __DIR__ . '/fixtures/falso.jpg';

// Pasta temporária exclusiva por teste; apagada ao fim do teste.
function pastaTemp(): string
{
    $pasta = sys_get_temp_dir() . '/estudos-prints-' . bin2hex(random_bytes(6));
    mkdir($pasta, 0777, true);
    return $pasta;
}

function apagarPasta(string $pasta): void
{
    foreach (glob($pasta . '/*') ?: [] as $arq) {
        unlink($arq);
    }
    rmdir($pasta);
}

// Banco com uma matéria e um assunto vivos, prontos para receber prints.
function bancoComAssunto(): Db
{
    $db = testDb();
    $sync = new Sync($db);
    $sync->enviar([
        ['entidade' => 'materias', 'id' => PRINT_MATERIA, 'campos' => ['nome' => 'Física', 'cor' => '#112233'], 'base_rev' => null, 'apagar' => false],
        ['entidade' => 'assuntos', 'id' => PRINT_ASSUNTO, 'campos' => ['materia_id' => PRINT_MATERIA, 'titulo' => 'Cinemática'], 'base_rev' => null, 'apagar' => false],
    ]);
    return $db;
}

function copiaTemp(string $origem, string $pasta): string
{
    $destino = $pasta . '/upload-' . bin2hex(random_bytes(4));
    copy($origem, $destino);
    return $destino;
}

function revAtualDoContador(Db $db): int
{
    return (int) $db->pdo()->query('SELECT valor FROM contador WHERE id = 1')->fetchColumn();
}

// Executa $fn esperando HttpErro; devolve a exceção para checar status e código.
function esperarHttpErro(callable $fn): HttpErro
{
    try {
        $fn();
    } catch (HttpErro $e) {
        return $e;
    }
    throw new FalhaDeTeste('esperado HttpErro, nada foi lancado');
}

teste('upload JPEG valido grava arquivo, largura, altura e transcricao pendente', function () {
    $pasta = pastaTemp();
    try {
        $db = bancoComAssunto();
        $prints = new Prints($db, $pasta);
        $print = $prints->receber(PRINT_ID, PRINT_ASSUNTO, copiaTemp(FIXTURE_JPG, $pasta), 3);
        igual(PRINT_ID, $print['id']);
        igual(40, $print['largura']);
        igual(30, $print['altura']);
        igual('pendente', $print['transcricao']);
        igual(3, $print['ordem']);
        igual(PRINT_ID . '.jpg', $print['arquivo']);
        verdadeiro(is_file($pasta . '/' . PRINT_ID . '.jpg'), 'arquivo deve existir na pasta');
    } finally {
        apagarPasta($pasta);
    }
});

teste('arquivo que nao e imagem lanca 415 com mensagem para o usuario', function () {
    $pasta = pastaTemp();
    try {
        $prints = new Prints(bancoComAssunto(), $pasta);
        $e = esperarHttpErro(fn() => $prints->receber(PRINT_ID, PRINT_ASSUNTO, copiaTemp(FIXTURE_FALSO, $pasta), 0));
        igual(415, $e->status);
        igual('Esse arquivo não é uma imagem. Envie JPG, PNG ou WebP.', $e->getMessage());
        verdadeiro(!is_file($pasta . '/' . PRINT_ID . '.jpg'), 'nada pode ser gravado');
    } finally {
        apagarPasta($pasta);
    }
});

teste('arquivo maior que 8 MB lanca 413', function () {
    $pasta = pastaTemp();
    try {
        $grande = $pasta . '/grande';
        $h = fopen($grande, 'wb');
        ftruncate($h, 8 * 1024 * 1024 + 1);
        fclose($h);
        $prints = new Prints(bancoComAssunto(), $pasta);
        $e = esperarHttpErro(fn() => $prints->receber(PRINT_ID, PRINT_ASSUNTO, $grande, 0));
        igual(413, $e->status);
        igual('A imagem passou de 8 MB.', $e->getMessage());
    } finally {
        apagarPasta($pasta);
    }
});

teste('mesmo id duas vezes devolve a linha existente sem duplicar nem consumir rev', function () {
    $pasta = pastaTemp();
    try {
        $db = bancoComAssunto();
        $prints = new Prints($db, $pasta);
        $primeiro = $prints->receber(PRINT_ID, PRINT_ASSUNTO, copiaTemp(FIXTURE_JPG, $pasta), 1);
        $revAntes = revAtualDoContador($db);
        $segundo = $prints->receber(PRINT_ID, PRINT_ASSUNTO, copiaTemp(FIXTURE_JPG, $pasta), 9);
        igual($primeiro, $segundo, 'reenvio devolve a linha existente');
        igual($revAntes, revAtualDoContador($db), 'reenvio nao consome rev');
        igual(1, (int) $db->pdo()->query('SELECT COUNT(*) FROM prints')->fetchColumn());
    } finally {
        apagarPasta($pasta);
    }
});

teste('id que nao e UUID e rejeitado com 400 antes de tocar o arquivo', function () {
    $pasta = pastaTemp();
    try {
        $db = bancoComAssunto();
        $prints = new Prints($db, $pasta);
        $e = esperarHttpErro(fn() => $prints->receber('../x', PRINT_ASSUNTO, copiaTemp(FIXTURE_JPG, $pasta), 0));
        igual(400, $e->status);
        igual('identificador_invalido', $e->codigo);
        igual(0, (int) $db->pdo()->query('SELECT COUNT(*) FROM prints')->fetchColumn());
    } finally {
        apagarPasta($pasta);
    }
});

teste('assunto inexistente ou apagado vira 400 com mensagem clara', function () {
    $pasta = pastaTemp();
    try {
        $db = bancoComAssunto();
        $prints = new Prints($db, $pasta);
        $e = esperarHttpErro(fn() => $prints->receber(PRINT_ID, PRINT_ID_2, copiaTemp(FIXTURE_JPG, $pasta), 0));
        igual(400, $e->status);
        igual('assunto_invalido', $e->codigo);
        verdadeiro(str_contains($e->getMessage(), 'assunto'), 'mensagem cita o assunto');

        $db->pdo()->exec("UPDATE assuntos SET apagado_em = 1 WHERE id = '" . PRINT_ASSUNTO . "'");
        $e = esperarHttpErro(fn() => $prints->receber(PRINT_ID, PRINT_ASSUNTO, copiaTemp(FIXTURE_JPG, $pasta), 0));
        igual('assunto_invalido', $e->codigo);
    } finally {
        apagarPasta($pasta);
    }
});

teste('caminhoArquivo devolve o arquivo de print vivo', function () {
    $pasta = pastaTemp();
    try {
        $prints = new Prints(bancoComAssunto(), $pasta);
        $prints->receber(PRINT_ID, PRINT_ASSUNTO, copiaTemp(FIXTURE_JPG, $pasta), 0);
        igual($pasta . '/' . PRINT_ID . '.jpg', $prints->caminhoArquivo(PRINT_ID));
    } finally {
        apagarPasta($pasta);
    }
});

teste('caminhoArquivo de print inexistente ou apagado vira 404', function () {
    $pasta = pastaTemp();
    try {
        $db = bancoComAssunto();
        $prints = new Prints($db, $pasta);
        $e = esperarHttpErro(fn() => $prints->caminhoArquivo(PRINT_ID));
        igual(404, $e->status);

        $prints->receber(PRINT_ID, PRINT_ASSUNTO, copiaTemp(FIXTURE_JPG, $pasta), 0);
        $db->pdo()->exec("UPDATE prints SET apagado_em = 1 WHERE id = '" . PRINT_ID . "'");
        $e = esperarHttpErro(fn() => $prints->caminhoArquivo(PRINT_ID));
        igual(404, $e->status);
    } finally {
        apagarPasta($pasta);
    }
});
