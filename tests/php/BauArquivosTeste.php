<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/BauArquivos.php';
require_once __DIR__ . '/../../app/Sync.php';

const BAU_ARQ_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const BAU_ARQ_CAT = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const FIXTURE_PDF = __DIR__ . '/fixtures/mini.pdf';

// Usa pastaTemp, apagarPasta, copiaTemp, revAtualDoContador e esperarHttpErro de PrintsTeste.php.

teste('bau arquivo: JPEG valido vira item tipo arquivo com titulo, nome, mime e tamanho', function () {
    $pasta = pastaTemp();
    try {
        $item = (new BauArquivos(testDb(), $pasta))->receber(BAU_ARQ_ID, copiaTemp(FIXTURE_JPG, $pasta), 'Foto da lousa.jpg', BAU_ARQ_CAT);
        igual('arquivo', $item['tipo']);
        igual('Foto da lousa', $item['titulo']);
        igual('Foto da lousa.jpg', $item['arquivo_nome']);
        igual('image/jpeg', $item['arquivo_mime']);
        igual(filesize(FIXTURE_JPG), $item['arquivo_bytes']);
        igual(BAU_ARQ_CAT, $item['categoria_id']);
        verdadeiro(is_file($pasta . '/' . BAU_ARQ_ID . '.jpg'), 'arquivo nao gravado');
    } finally {
        apagarPasta($pasta);
    }
});

teste('bau arquivo: PDF valido grava .pdf e entrega caminho, mime e nome', function () {
    $pasta = pastaTemp();
    try {
        $arqs = new BauArquivos(testDb(), $pasta);
        $item = $arqs->receber(BAU_ARQ_ID, copiaTemp(FIXTURE_PDF, $pasta), 'Currículo 2026.pdf', null);
        igual('application/pdf', $item['arquivo_mime']);
        igual(null, $item['categoria_id']);
        $info = $arqs->arquivo(BAU_ARQ_ID);
        igual($pasta . '/' . BAU_ARQ_ID . '.pdf', $info['caminho']);
        igual('application/pdf', $info['mime']);
        igual('Currículo 2026.pdf', $info['nome']);
    } finally {
        apagarPasta($pasta);
    }
});

teste('bau arquivo: HTML com nome .pdf e recusado com 415', function () {
    $pasta = pastaTemp();
    try {
        $falso = $pasta . '/falso';
        file_put_contents($falso, '<html><script>alert(1)</script></html>');
        $e = esperarHttpErro(fn() => (new BauArquivos(testDb(), $pasta))->receber(BAU_ARQ_ID, $falso, 'cv.pdf', null));
        igual(415, $e->status);
        $e = esperarHttpErro(fn() => (new BauArquivos(testDb(), $pasta))->receber(BAU_ARQ_ID, copiaTemp(FIXTURE_FALSO, $pasta), 'x.jpg', null));
        igual(415, $e->status);
    } finally {
        apagarPasta($pasta);
    }
});

teste('bau arquivo: acima de 10 MB e recusado com 413', function () {
    $pasta = pastaTemp();
    try {
        $grande = $pasta . '/grande';
        file_put_contents($grande, '%PDF-' . str_repeat('a', BauArquivos::LIMITE_BYTES));
        $e = esperarHttpErro(fn() => (new BauArquivos(testDb(), $pasta))->receber(BAU_ARQ_ID, $grande, 'g.pdf', null));
        igual(413, $e->status);
    } finally {
        apagarPasta($pasta);
    }
});

teste('bau arquivo: reenvio com mesmo id devolve a linha sem rev novo', function () {
    $pasta = pastaTemp();
    try {
        $db = testDb();
        $arqs = new BauArquivos($db, $pasta);
        $primeiro = $arqs->receber(BAU_ARQ_ID, copiaTemp(FIXTURE_PDF, $pasta), 'a.pdf', null);
        $rev = revAtualDoContador($db);
        $segundo = $arqs->receber(BAU_ARQ_ID, copiaTemp(FIXTURE_PDF, $pasta), 'a.pdf', null);
        igual($primeiro['rev'], $segundo['rev']);
        igual($rev, revAtualDoContador($db));
    } finally {
        apagarPasta($pasta);
    }
});

teste('bau arquivo: id de item que nao e arquivo e recusado; arquivo apagado da 404', function () {
    $pasta = pastaTemp();
    try {
        $db = testDb();
        $sync = new Sync($db);
        $sync->enviar([['entidade' => 'bau_itens', 'id' => BAU_ARQ_ID, 'campos' => ['tipo' => 'link'], 'base_rev' => null, 'apagar' => false]]);
        $arqs = new BauArquivos($db, $pasta);
        igual(400, esperarHttpErro(fn() => $arqs->receber(BAU_ARQ_ID, copiaTemp(FIXTURE_PDF, $pasta), 'a.pdf', null))->status);
        igual(404, esperarHttpErro(fn() => $arqs->arquivo(BAU_ARQ_ID))->status);

        $outro = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
        $arqs->receber($outro, copiaTemp(FIXTURE_PDF, $pasta), 'b.pdf', null);
        $sync->enviar([['entidade' => 'bau_itens', 'id' => $outro, 'campos' => [], 'base_rev' => null, 'apagar' => true]]);
        igual(404, esperarHttpErro(fn() => $arqs->arquivo($outro))->status);
    } finally {
        apagarPasta($pasta);
    }
});

teste('bau arquivo: nome com caminho e controles e limpo', function () {
    igual('x.pdf', BauArquivos::limparNome('../../x.pdf'));
    igual('cv.pdf', BauArquivos::limparNome("C:\\Users\\eu\\c\x01v.pdf"));
    igual('arquivo', BauArquivos::limparNome('..'));
});

teste('bau arquivo: campos do formulario precisam ser texto e categoria um id', function () {
    lanca(HttpErro::class, fn() => BauArquivos::conferirCampos(['x'], 'a.pdf', null));
    lanca(HttpErro::class, fn() => BauArquivos::conferirCampos(BAU_ARQ_ID, 'a.pdf', 'nao-e-id'));
    BauArquivos::conferirCampos(BAU_ARQ_ID, 'a.pdf', '');
    BauArquivos::conferirCampos(BAU_ARQ_ID, 'a.pdf', BAU_ARQ_CAT);
    verdadeiro(true);
});
