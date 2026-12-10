<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/Anexos.php';
require_once __DIR__ . '/../../app/Sync.php';

const ANEXO_ID = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const ANEXO_ASSUNTO = '55555555-5555-4555-8555-555555555555';
const ANEXO_PDF = __DIR__ . '/fixtures/mini.pdf';
const ANEXO_JPG = __DIR__ . '/fixtures/mini.jpg';

// Usa pastaTemp, apagarPasta, copiaTemp, bancoComAssunto, revAtualDoContador e esperarHttpErro de PrintsTeste.php.

teste('anexo: PDF valido grava <id>.pdf e devolve nome e bytes', function () {
    $pasta = pastaTemp();
    try {
        $anexo = (new Anexos(bancoComAssunto(), $pasta))->receber(ANEXO_ID, ANEXO_ASSUNTO, copiaTemp(ANEXO_PDF, $pasta), 'Rede de computadores.pdf');
        igual(ANEXO_ASSUNTO, $anexo['assunto_id']);
        igual('Rede de computadores.pdf', $anexo['arquivo_nome']);
        igual(filesize(ANEXO_PDF), $anexo['arquivo_bytes']);
        igual(ANEXO_ID . '.pdf', $anexo['arquivo']);
        verdadeiro(is_int($anexo['rev']) && $anexo['rev'] > 0, 'rev inteiro');
        verdadeiro(is_file($pasta . '/' . ANEXO_ID . '.pdf'), 'arquivo nao gravado');
    } finally {
        apagarPasta($pasta);
    }
});

teste('anexo: HTML renomeado .pdf e JPEG com nome .pdf sao recusados com 415', function () {
    $pasta = pastaTemp();
    try {
        $anexos = new Anexos(bancoComAssunto(), $pasta);
        $html = $pasta . '/falso';
        file_put_contents($html, '<html><script>alert(1)</script></html>');
        igual(415, esperarHttpErro(fn() => $anexos->receber(ANEXO_ID, ANEXO_ASSUNTO, $html, 'cv.pdf'))->status);
        igual(415, esperarHttpErro(fn() => $anexos->receber(ANEXO_ID, ANEXO_ASSUNTO, copiaTemp(ANEXO_JPG, $pasta), 'foto.pdf'))->status);
        verdadeiro(!is_file($pasta . '/' . ANEXO_ID . '.pdf'), 'nada deve ser gravado');
    } finally {
        apagarPasta($pasta);
    }
});

teste('anexo: acima de 10 MB e recusado com 413', function () {
    $pasta = pastaTemp();
    try {
        $grande = $pasta . '/grande';
        file_put_contents($grande, '%PDF-' . str_repeat('a', Anexos::LIMITE_BYTES));
        $e = esperarHttpErro(fn() => (new Anexos(bancoComAssunto(), $pasta))->receber(ANEXO_ID, ANEXO_ASSUNTO, $grande, 'g.pdf'));
        igual(413, $e->status);
        igual('arquivo_grande', $e->codigo);
    } finally {
        apagarPasta($pasta);
    }
});

teste('anexo: assunto inexistente ou apagado e recusado com 400 assunto_invalido', function () {
    $pasta = pastaTemp();
    try {
        $db = bancoComAssunto();
        $anexos = new Anexos($db, $pasta);
        $e = esperarHttpErro(fn() => $anexos->receber(ANEXO_ID, '99999999-9999-4999-8999-999999999999', copiaTemp(ANEXO_PDF, $pasta), 'a.pdf'));
        igual(400, $e->status);
        igual('assunto_invalido', $e->codigo);
        $db->pdo()->exec("UPDATE assuntos SET apagado_em = 1 WHERE id = '" . ANEXO_ASSUNTO . "'");
        igual('assunto_invalido', esperarHttpErro(fn() => $anexos->receber(ANEXO_ID, ANEXO_ASSUNTO, copiaTemp(ANEXO_PDF, $pasta), 'a.pdf'))->codigo);
    } finally {
        apagarPasta($pasta);
    }
});

teste('anexo: reenvio com mesmo id devolve a linha sem rev novo', function () {
    $pasta = pastaTemp();
    try {
        $db = bancoComAssunto();
        $anexos = new Anexos($db, $pasta);
        $primeiro = $anexos->receber(ANEXO_ID, ANEXO_ASSUNTO, copiaTemp(ANEXO_PDF, $pasta), 'a.pdf');
        $rev = revAtualDoContador($db);
        $segundo = $anexos->receber(ANEXO_ID, ANEXO_ASSUNTO, copiaTemp(ANEXO_PDF, $pasta), 'a.pdf');
        igual($primeiro['rev'], $segundo['rev']);
        igual($rev, revAtualDoContador($db));
    } finally {
        apagarPasta($pasta);
    }
});

teste('anexo: arquivo() entrega caminho e nome; apagado pela sync da 404', function () {
    $pasta = pastaTemp();
    try {
        $db = bancoComAssunto();
        $anexos = new Anexos($db, $pasta);
        $anexos->receber(ANEXO_ID, ANEXO_ASSUNTO, copiaTemp(ANEXO_PDF, $pasta), 'Rede.pdf');
        $info = $anexos->arquivo(ANEXO_ID);
        igual($pasta . '/' . ANEXO_ID . '.pdf', $info['caminho']);
        igual('Rede.pdf', $info['nome']);
        (new Sync($db))->enviar([['entidade' => 'anexos', 'id' => ANEXO_ID, 'campos' => [], 'base_rev' => null, 'apagar' => true]]);
        $e = esperarHttpErro(fn() => $anexos->arquivo(ANEXO_ID));
        igual(404, $e->status);
        igual('anexo_nao_encontrado', $e->codigo);
        igual(404, esperarHttpErro(fn() => $anexos->arquivo('nao-e-id'))->status);
    } finally {
        apagarPasta($pasta);
    }
});

teste('anexo: nome com caminho e controles e limpo', function () {
    igual('x.pdf', Anexos::limparNome('../../x.pdf'));
    igual('cv.pdf', Anexos::limparNome("C:\Users\eu\c\x01v.pdf"));
    igual('arquivo', Anexos::limparNome('..'));
});

teste('anexo: campos do formulario invalidos viram 400', function () {
    lanca(HttpErro::class, fn() => Anexos::conferirCampos(['x'], ANEXO_ASSUNTO, 'a.pdf'));
    lanca(HttpErro::class, fn() => Anexos::conferirCampos(ANEXO_ID, ['x'], 'a.pdf'));
    lanca(HttpErro::class, fn() => Anexos::conferirCampos(ANEXO_ID, ANEXO_ASSUNTO, ['a.pdf']));
    Anexos::conferirCampos(ANEXO_ID, ANEXO_ASSUNTO, 'a.pdf');
    verdadeiro(true);
});

teste('anexo: corpo acima do limite do PHP (multipart vazio) vira 413', function () {
    $e = esperarHttpErro(fn() => Anexos::conferirEnvio([], [], 20000000, 'multipart/form-data; boundary=x'));
    igual(413, $e->status);
    Anexos::conferirEnvio(['arquivo' => []], ['id' => 'x'], 100, 'multipart/form-data; boundary=x');
    verdadeiro(true);
});
