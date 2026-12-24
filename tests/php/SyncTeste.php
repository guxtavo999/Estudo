<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/Sync.php';

const SYNC_MATERIA = '11111111-1111-4111-8111-111111111111';
const SYNC_ASSUNTO = '22222222-2222-4222-8222-222222222222';
const SYNC_NOTA = '33333333-3333-4333-8333-333333333333';

function sincMudanca(string $entidade, string $id, array $campos = [], ?int $baseRev = null, bool $apagar = false): array
{
    return ['entidade' => $entidade, 'id' => $id, 'campos' => $campos, 'base_rev' => $baseRev, 'apagar' => $apagar];
}

teste('materia criada via enviar aparece em puxar(0)', function () {
    $sync = new Sync(testDb());
    $sync->enviar([sincMudanca('materias', SYNC_MATERIA, ['nome' => 'Matemática', 'cor' => '#123456'])]);
    $nomes = array_column($sync->puxar(0)['mudancas']['materias'], 'nome', 'id');
    igual('Matemática', $nomes[SYNC_MATERIA] ?? null);
});

teste('puxar(rev_atual) devolve listas vazias', function () {
    $sync = new Sync(testDb());
    $r = $sync->enviar([sincMudanca('materias', SYNC_MATERIA, ['nome' => 'Matemática', 'cor' => '#123456'])]);
    $p = $sync->puxar($r['rev_atual']);
    foreach (Sync::ENTIDADES as $e) {
        igual([], $p['mudancas'][$e], "entidade $e");
    }
    igual($r['rev_atual'], $p['rev_atual']);
});

teste('campos fora da lista branca (rev, senha_hash) sao ignorados', function () {
    $db = testDb();
    $sync = new Sync($db);
    $sync->enviar([sincMudanca('materias', SYNC_MATERIA, ['nome' => 'X', 'cor' => '#000000', 'rev' => 999, 'senha_hash' => 'x'])]);
    $linha = $db->pdo()->query("SELECT * FROM materias WHERE id = '" . SYNC_MATERIA . "'")->fetch();
    verdadeiro($linha['rev'] != 999, 'rev do cliente nao pode ser gravado');
    verdadeiro(!array_key_exists('senha_hash', $linha), 'senha_hash nao e coluna de materias');
});

teste('entidade desconhecida vai para rejeitados', function () {
    $sync = new Sync(testDb());
    $r = $sync->enviar([sincMudanca('usuario', SYNC_MATERIA)]);
    igual(1, count($r['rejeitados']));
    igual('usuario', $r['rejeitados'][0]['entidade']);
});

teste('id com formato invalido vai para rejeitados', function () {
    $sync = new Sync(testDb());
    $r = $sync->enviar([sincMudanca('materias', 'nao-e-uuid', ['nome' => 'X', 'cor' => '#000000'])]);
    igual('sincronizacao_invalida', $r['rejeitados'][0]['codigo']);
});

teste('atividade aceita dia AAAA-MM-DD e rejeita uuid', function () {
    $sync = new Sync(testDb());
    $sync->enviar([sincMudanca('atividade', '2026-11-30')]);
    $ids = array_column($sync->puxar(0)['mudancas']['atividade'], 'id');
    igual(['2026-11-30'], $ids);
    $r = $sync->enviar([sincMudanca('atividade', SYNC_MATERIA)]);
    igual(1, count($r['rejeitados']));
});

teste('prints nao podem ser criados por enviar', function () {
    $sync = new Sync(testDb());
    $r = $sync->enviar([sincMudanca('prints', SYNC_NOTA, ['assunto_id' => SYNC_ASSUNTO, 'ordem' => 1])]);
    igual(1, count($r['rejeitados']));
    igual([], $sync->puxar(0)['mudancas']['prints']);
});

teste('apagar preenche apagado_em e a linha aparece em puxar', function () {
    $sync = new Sync(testDb());
    $sync->enviar([sincMudanca('materias', SYNC_MATERIA, ['nome' => 'X', 'cor' => '#000000'])]);
    $sync->enviar([sincMudanca('materias', SYNC_MATERIA, [], null, true)]);
    $linha = null;
    foreach ($sync->puxar(0)['mudancas']['materias'] as $m) {
        if ($m['id'] === SYNC_MATERIA) {
            $linha = $m;
        }
    }
    verdadeiro($linha !== null, 'linha apagada deve aparecer em puxar');
    verdadeiro($linha['apagado_em'] !== null, 'apagado_em deve estar preenchido');
});

teste('conflito: texto de B vai para nota nova "Conflito: ..." e A permanece', function () {
    $db = testDb();
    $sync = new Sync($db);
    $sync->enviar([sincMudanca('assuntos', SYNC_ASSUNTO, ['materia_id' => '5f1c0000-0000-4000-8000-000000000001', 'titulo' => 'Algebra'])]);
    $r = $sync->enviar([sincMudanca('notas', SYNC_NOTA, ['assunto_id' => SYNC_ASSUNTO, 'texto' => 'original', 'ordem' => 2])]);
    $revBase = $r['rev_atual'];
    $sync->enviar([sincMudanca('notas', SYNC_NOTA, ['texto' => 'texto de A'], $revBase)]);
    $res = $sync->enviar([sincMudanca('notas', SYNC_NOTA, ['texto' => 'texto de B'], $revBase)]);

    igual(1, count($res['conflitos']));
    igual(1, count($res['conflitos']), 'conflito ocorreu');
    igual(SYNC_NOTA, $res['conflitos'][0]['id']);
    $novaId = $res['conflitos'][0]['nova_nota_id'];
    $st = $db->pdo()->prepare('SELECT texto, assunto_id, ordem FROM notas WHERE id = ?');
    $st->execute([SYNC_NOTA]);
    igual('texto de A', $st->fetch()['texto'], 'servidor mantem texto de A');
    $st->execute([$novaId]);
    $nova = $st->fetch();
    igual('Conflito: texto de B', $nova['texto']);
    igual(SYNC_ASSUNTO, $nova['assunto_id']);
    igual(3, (int) $nova['ordem'], 'ordem = original + 1');
});

teste('base_rev atual nao gera conflito', function () {
    $sync = new Sync(testDb());
    $sync->enviar([sincMudanca('assuntos', SYNC_ASSUNTO, ['materia_id' => '5f1c0000-0000-4000-8000-000000000001', 'titulo' => 'Algebra'])]);
    $r = $sync->enviar([sincMudanca('notas', SYNC_NOTA, ['assunto_id' => SYNC_ASSUNTO, 'texto' => 'a'])]);
    $res = $sync->enviar([sincMudanca('notas', SYNC_NOTA, ['texto' => 'b'], $r['rev_atual'])]);
    igual([], $res['conflitos']);
});

teste('rev pulado: rev_atual de puxar e o da materia gravada, nao o do contador', function () {
    $db = testDb();
    $sync = new Sync($db);
    $db->proximoRev(); // consome rev sem gravar linha (transacao em andamento)
    $r = $sync->enviar([sincMudanca('materias', SYNC_MATERIA, ['nome' => 'X', 'cor' => '#000000'])]);
    igual(5, $r['rev_atual'], 'rev da materia gravada');
    $db->proximoRev(); // contador avanca sem linha
    igual(5, $sync->puxar(0)['rev_atual'], 'puxar nao deve usar o valor do contador');
});

function sincCriarNotaBase(Sync $sync, string $textoOriginal): void
{
    $sync->enviar([sincMudanca('assuntos', SYNC_ASSUNTO, ['materia_id' => '5f1c0000-0000-4000-8000-000000000001', 'titulo' => 'Algebra'])]);
    $sync->enviar([sincMudanca('notas', SYNC_NOTA, ['assunto_id' => SYNC_ASSUNTO, 'texto' => $textoOriginal, 'ordem' => 1])]);
}

teste('C1: reenvio de criacao com texto diferente preserva edicao de B e gera copia', function () {
    $db = testDb();
    $sync = new Sync($db);
    sincCriarNotaBase($sync, 'texto de A');
    $base = sincRevNota($db);
    $sync->enviar([sincMudanca('notas', SYNC_NOTA, ['texto' => 'texto de B'], $base)]);
    $res = $sync->enviar([sincMudanca('notas', SYNC_NOTA, ['assunto_id' => SYNC_ASSUNTO, 'texto' => 'texto de A', 'ordem' => 1])]);
    igual(1, count($res['conflitos']), 'reenvio sem base gera conflito');
    $texto = $db->pdo()->query("SELECT texto FROM notas WHERE id = '" . SYNC_NOTA . "'")->fetchColumn();
    igual('texto de B', $texto, 'texto de B sobrevive');
    $copias = (int) $db->pdo()->query("SELECT COUNT(*) FROM notas WHERE texto = 'Conflito: texto de A'")->fetchColumn();
    igual(1, $copias);
});

teste('C1: reenvio de criacao com texto igual nao gera rev nem copia', function () {
    $db = testDb();
    $sync = new Sync($db);
    sincCriarNotaBase($sync, 'mesmo');
    $antes = $sync->puxar(0)['rev_atual'];
    $res = $sync->enviar([sincMudanca('notas', SYNC_NOTA, ['texto' => 'mesmo'])]);
    igual([], $res['conflitos']);
    igual(0, $res['rev_atual'], 'nada gravado');
    igual($antes, $sync->puxar(0)['rev_atual']);
});

teste('C2: lote misto: valido e confirmado, invalido em rejeitados', function () {
    $sync = new Sync(testDb());
    $r = $sync->enviar([
        sincMudanca('materias', SYNC_MATERIA, ['nome' => 'Matemática', 'cor' => '#123456']),
        sincMudanca('usuario', SYNC_NOTA),
    ]);
    igual(1, count($r['rejeitados']));
    igual(['entidade' => 'usuario', 'id' => SYNC_NOTA, 'codigo' => 'sincronizacao_invalida', 'erro' => $r['rejeitados'][0]['erro']], $r['rejeitados'][0]);
    $ids = array_column($sync->puxar(0)['mudancas']['materias'], 'id');
    verdadeiro(in_array(SYNC_MATERIA, $ids, true), 'item valido deve ser gravado');
});

teste('C2: apagar de linha nunca sincronizada e no-op sem erro', function () {
    $db = testDb();
    $sync = new Sync($db);
    $r = $sync->enviar([sincMudanca('materias', SYNC_MATERIA, [], null, true)]);
    igual([], $r['rejeitados']);
    igual(0, $r['rev_atual'], 'nada gravado');
    $n = (int) $db->pdo()->query("SELECT COUNT(*) FROM materias WHERE id = '" . SYNC_MATERIA . "'")->fetchColumn();
    igual(0, $n);
});

teste('I3: reenviar a mesma mudanca conflitante gera exatamente uma copia', function () {
    $db = testDb();
    $sync = new Sync($db);
    sincCriarNotaBase($sync, 'texto de A');
    $base = sincRevNota($db);
    $sync->enviar([sincMudanca('notas', SYNC_NOTA, ['texto' => 'texto de A2'], $base)]);
    $envio = sincMudanca('notas', SYNC_NOTA, ['texto' => 'texto de B'], $base);
    $primeiro = $sync->enviar([$envio]);
    $segundo = $sync->enviar([$envio]);
    igual(1, count($primeiro['conflitos']), 'primeiro envio gera conflito');
    igual(1, count($segundo['conflitos']), 'reenvio tambem reporta o conflito');
    igual($primeiro['conflitos'][0]['nova_nota_id'], $segundo['conflitos'][0]['nova_nota_id']);
    $copias = (int) $db->pdo()->query("SELECT COUNT(*) FROM notas WHERE texto = 'Conflito: texto de B'")->fetchColumn();
    igual(1, $copias);
});

teste('I4: apagar de linha ja apagada e no-op (sem rev novo, apagado_em igual)', function () {
    $db = testDb();
    $sync = new Sync($db);
    $sync->enviar([sincMudanca('materias', SYNC_MATERIA, ['nome' => 'X', 'cor' => '#000000'])]);
    $sync->enviar([sincMudanca('materias', SYNC_MATERIA, [], null, true)]);
    $st = $db->pdo()->prepare("SELECT rev, apagado_em FROM materias WHERE id = ?");
    $st->execute([SYNC_MATERIA]);
    $antes = $st->fetch();
    $r = $sync->enviar([sincMudanca('materias', SYNC_MATERIA, [], null, true)]);
    igual(0, $r['rev_atual'], 'nenhum rev novo');
    $st->execute([SYNC_MATERIA]);
    $depois = $st->fetch();
    igual($antes, $depois);
});

teste('I5: campo de tipo invalido vai para rejeitados com campo_invalido, sem erro 500', function () {
    $sync = new Sync(testDb());
    $sync->enviar([sincMudanca('notas', SYNC_NOTA, ['assunto_id' => SYNC_ASSUNTO, 'texto' => 'ok', 'ordem' => 1])]);
    $r = $sync->enviar([
        sincMudanca('notas', SYNC_NOTA, ['texto' => null]),
        sincMudanca('notas', SYNC_NOTA, ['ordem' => [1]]),
    ]);
    igual(2, count($r['rejeitados']));
    igual('campo_invalido', $r['rejeitados'][0]['codigo']);
    igual('campo_invalido', $r['rejeitados'][1]['codigo']);
});

function sincRevNota(Db $db): int
{
    return (int) $db->pdo()->query("SELECT rev FROM notas WHERE id = '" . SYNC_NOTA . "'")->fetchColumn();
}

teste('falha nao-SyncErro em um item (PDOException) desfaz o lote inteiro', function () {
    $db = testDb();
    $db->pdo()->exec("CREATE TRIGGER falha_cards BEFORE INSERT ON cards BEGIN SELECT RAISE(ABORT, 'falha simulada'); END");
    $sync = new Sync($db);
    lanca(PDOException::class, fn() => $sync->enviar([
        sincMudanca('materias', SYNC_MATERIA, ['nome' => 'X', 'cor' => '#000000']),
        sincMudanca('cards', SYNC_NOTA, ['tipo' => 'pergunta', 'conteudo' => 'c']),
    ]));
    $n = (int) $db->pdo()->query("SELECT COUNT(*) FROM materias WHERE id = '" . SYNC_MATERIA . "'")->fetchColumn();
    igual(0, $n, 'materia do lote nao deve ficar gravada');
    igual(4, $db->proximoRev(), 'contador voltou ao estado anterior ao lote');
});

teste('campo de texto acima do tamanho da coluna vai para rejeitados com campo_invalido (por entidade)', function () {
    $casos = [
        ['materias', SYNC_MATERIA, ['nome' => str_repeat('a', 121), 'cor' => '#000000']],
        ['materias', SYNC_MATERIA, ['nome' => 'X', 'cor' => str_repeat('a', 10)]],
        ['assuntos', SYNC_ASSUNTO, ['materia_id' => SYNC_MATERIA, 'titulo' => str_repeat('a', 201)]],
        ['notas', SYNC_NOTA, ['assunto_id' => SYNC_ASSUNTO, 'texto' => str_repeat('a', 16384)]],
        ['prints', SYNC_NOTA, ['assunto_id' => str_repeat('a', 37)]],
        ['bau_itens', SYNC_NOTA, ['tipo' => str_repeat('a', 9)]],
        ['bau_itens', SYNC_NOTA, ['tipo' => 'video', 'titulo' => str_repeat('a', 301)]],
        ['cards', SYNC_NOTA, ['tipo' => str_repeat('a', 11), 'conteudo' => 'c']],
    ];
    foreach ($casos as [$entidade, $id, $campos]) {
        $sync = new Sync(testDb());
        $r = $sync->enviar([sincMudanca($entidade, $id, $campos)]);
        igual('campo_invalido', $r['rejeitados'][0]['codigo'] ?? null, "$entidade");
        verdadeiro(!in_array($id, array_column($sync->puxar(0)['mudancas'][$entidade], 'id'), true), "$entidade nada gravado");
    }
});

teste('campo de texto no limite exato da coluna e aceito (contado em caracteres, nao bytes)', function () {
    $sync = new Sync(testDb());
    $r = $sync->enviar([sincMudanca('materias', SYNC_MATERIA, ['nome' => str_repeat('ã', 120), 'cor' => '#000000'])]);
    igual([], $r['rejeitados']);
    $nome = array_column($sync->puxar(0)['mudancas']['materias'], 'nome', 'id')[SYNC_MATERIA] ?? '';
    igual(120, mb_strlen($nome));
});

teste('edicao de nota apagada a ressuscita com a edicao aplicada', function () {
    $sync = new Sync(testDb());
    $sync->enviar([sincMudanca('notas', SYNC_NOTA, ['assunto_id' => SYNC_ASSUNTO, 'texto' => 'antigo', 'ordem' => 1])]);
    $sync->enviar([sincMudanca('notas', SYNC_NOTA, [], null, true)]);
    $r = $sync->enviar([sincMudanca('notas', SYNC_NOTA, ['texto' => 'novo'], 1)]);
    igual([], $r['rejeitados']);
    $linha = array_values(array_filter($sync->puxar(0)['mudancas']['notas'], fn($n) => $n['id'] === SYNC_NOTA))[0];
    igual(null, $linha['apagado_em']);
    igual('novo', $linha['texto']);
    igual((int) $r['rev_atual'], (int) $linha['rev'], 'rev nova gravada');
});

teste('edicao de item apagado (nao nota) vai para rejeitados com codigo apagado e nao grava', function () {
    $sync = new Sync(testDb());
    $sync->enviar([sincMudanca('materias', SYNC_MATERIA, ['nome' => 'X', 'cor' => '#000000'])]);
    $sync->enviar([sincMudanca('materias', SYNC_MATERIA, [], null, true)]);
    $r = $sync->enviar([sincMudanca('materias', SYNC_MATERIA, ['nome' => 'Editado'])]);
    igual('apagado', $r['rejeitados'][0]['codigo'] ?? null);
    igual('Este item foi apagado em outro aparelho.', $r['rejeitados'][0]['erro'] ?? null);
    $linha = array_values(array_filter($sync->puxar(0)['mudancas']['materias'], fn($m) => $m['id'] === SYNC_MATERIA))[0];
    igual('X', $linha['nome']);
    verdadeiro($linha['apagado_em'] !== null, 'continua apagada');
});

const SYNC_CATEGORIA = '66666666-6666-4666-8666-666666666666';
const SYNC_ITEM_BAU = '77777777-7777-4777-8777-777777777777';

teste('bau_categorias: criada via enviar aparece em puxar; sem nome vai para rejeitados', function () {
    $sync = new Sync(testDb());
    $r = $sync->enviar([
        sincMudanca('bau_categorias', SYNC_CATEGORIA, ['nome' => 'Ferramentas', 'ordem' => 1]),
        sincMudanca('bau_categorias', SYNC_NOTA, ['ordem' => 2]),
    ]);
    igual(1, count($r['rejeitados']));
    igual('campo_obrigatorio', $r['rejeitados'][0]['codigo']);
    $linhas = $sync->puxar(0)['mudancas']['bau_categorias'];
    igual(1, count($linhas));
    igual('Ferramentas', $linhas[0]['nome']);
});

teste('bau_itens aceita categoria_id e nome de categoria acima de 60 e recusado', function () {
    $sync = new Sync(testDb());
    $r = $sync->enviar([
        sincMudanca('bau_itens', SYNC_ITEM_BAU, ['tipo' => 'link', 'url' => 'https://a.dev', 'categoria_id' => SYNC_CATEGORIA]),
        sincMudanca('bau_categorias', SYNC_CATEGORIA, ['nome' => str_repeat('a', 61)]),
    ]);
    igual(1, count($r['rejeitados']));
    igual(SYNC_CATEGORIA, $sync->puxar(0)['mudancas']['bau_itens'][0]['categoria_id']);
});

teste('bau_itens: sync nao cria tipo arquivo nem transforma item em arquivo', function () {
    $sync = new Sync(testDb());
    $r = $sync->enviar([sincMudanca('bau_itens', SYNC_ITEM_BAU, ['tipo' => 'arquivo'])]);
    igual('criacao_nao_permitida', $r['rejeitados'][0]['codigo']);
    $sync->enviar([sincMudanca('bau_itens', SYNC_ITEM_BAU, ['tipo' => 'link', 'url' => 'https://a.dev'])]);
    $r = $sync->enviar([sincMudanca('bau_itens', SYNC_ITEM_BAU, ['tipo' => 'arquivo'])]);
    igual('criacao_nao_permitida', $r['rejeitados'][0]['codigo']);
});

teste('bau_itens: item arquivo nao muda de tipo, mas aceita nota, titulo e categoria', function () {
    $db = testDb();
    $db->pdo()->exec("INSERT INTO bau_itens (id, rev, tipo, arquivo) VALUES ('" . SYNC_ITEM_BAU . "', 1, 'arquivo', 'x.pdf')");
    $sync = new Sync($db);
    $r = $sync->enviar([sincMudanca('bau_itens', SYNC_ITEM_BAU, ['tipo' => 'link'])]);
    igual('campo_invalido', $r['rejeitados'][0]['codigo']);
    $r = $sync->enviar([sincMudanca('bau_itens', SYNC_ITEM_BAU, ['nota' => 'meu cv', 'titulo' => 'CV', 'categoria_id' => SYNC_CATEGORIA, 'arquivo' => 'outro.php'])]);
    igual([], $r['rejeitados']);
    $linha = $db->pdo()->query("SELECT * FROM bau_itens WHERE id = '" . SYNC_ITEM_BAU . "'")->fetch();
    igual('meu cv', $linha['nota']);
    igual('x.pdf', $linha['arquivo'], 'campo arquivo fora da lista branca');
});

// Apagar um print ou arquivo do Baú também remove o arquivo do disco (só depois de gravar a transação).
teste('apagar print remove o arquivo do disco; item sem arquivo e outras entidades nao quebram', function () {
    $db = testDb();
    $pasta = sys_get_temp_dir() . '/estudos-sync-' . bin2hex(random_bytes(6));
    mkdir($pasta, 0777, true);
    $sync = new Sync($db, ['prints' => $pasta, 'bau_itens' => $pasta]);
    $sync->enviar([sincMudanca('materias', SYNC_MATERIA, ['nome' => 'M', 'cor' => '#fff'])]);
    $sync->enviar([sincMudanca('assuntos', SYNC_ASSUNTO, ['materia_id' => SYNC_MATERIA, 'titulo' => 'A'])]);
    $idPrint = '44444444-4444-4444-8444-444444444444';
    $idBau = '55555555-5555-4555-8555-555555555555';
    $idLink = '66666666-6666-4666-8666-666666666666';
    $pdo = $db->pdo();
    $pdo->exec("INSERT INTO prints (id, rev, criado_em, atualizado_em, assunto_id, arquivo, largura, altura, ordem, transcricao, tentativas) VALUES ('$idPrint', 100, 1, 1, '" . SYNC_ASSUNTO . "', '$idPrint.png', 1, 1, 0, 'pendente', 0)");
    $pdo->exec("INSERT INTO bau_itens (id, rev, criado_em, atualizado_em, tipo, arquivo, arquivo_nome, arquivo_mime, arquivo_bytes) VALUES ('$idBau', 101, 1, 1, 'arquivo', '$idBau.pdf', 'x.pdf', 'application/pdf', 1)");
    $sync->enviar([sincMudanca('bau_itens', $idLink, ['tipo' => 'link', 'url' => 'https://exemplo.com'])]);
    file_put_contents("$pasta/$idPrint.png", 'x');
    file_put_contents("$pasta/$idBau.pdf", 'x');

    $sync->enviar([
        sincMudanca('prints', $idPrint, [], null, true),
        sincMudanca('bau_itens', $idBau, [], null, true),
        sincMudanca('bau_itens', $idLink, [], null, true),
        sincMudanca('assuntos', SYNC_ASSUNTO, [], null, true),
    ]);
    igual(false, is_file("$pasta/$idPrint.png"), 'arquivo do print some');
    igual(false, is_file("$pasta/$idBau.pdf"), 'arquivo do Baú some');
});

teste('apagar print sem pasta configurada (Sync sem pastas) segue so marcando apagado_em', function () {
    $db = testDb();
    $sync = new Sync($db);
    $sync->enviar([sincMudanca('materias', SYNC_MATERIA, ['nome' => 'M', 'cor' => '#fff'])]);
    $r = $sync->enviar([sincMudanca('materias', SYNC_MATERIA, [], null, true)]);
    igual([], $r['rejeitados']);
});

teste('apagar anexo remove o arquivo do disco', function () {
    $db = testDb();
    $pasta = sys_get_temp_dir() . '/estudos-sync-' . bin2hex(random_bytes(6));
    mkdir($pasta, 0777, true);
    $sync = new Sync($db, ['anexos' => $pasta]);
    $sync->enviar([sincMudanca('materias', SYNC_MATERIA, ['nome' => 'M', 'cor' => '#fff'])]);
    $sync->enviar([sincMudanca('assuntos', SYNC_ASSUNTO, ['materia_id' => SYNC_MATERIA, 'titulo' => 'A'])]);
    $idAnexo = '77777777-7777-4777-8777-777777777777';
    $db->pdo()->exec("INSERT INTO anexos (id, rev, criado_em, atualizado_em, assunto_id, arquivo, arquivo_nome, arquivo_bytes) VALUES ('$idAnexo', 100, 1, 1, '" . SYNC_ASSUNTO . "', '$idAnexo.pdf', 'x.pdf', 1)");
    file_put_contents("$pasta/$idAnexo.pdf", 'x');

    $r = $sync->enviar([sincMudanca('anexos', $idAnexo, [], null, true)]);
    igual([], $r['rejeitados']);
    igual(false, is_file("$pasta/$idAnexo.pdf"), 'PDF do anexo some');
    $puxados = array_column($sync->puxar(0)['mudancas']['anexos'], 'apagado_em', 'id');
    verdadeiro(($puxados[$idAnexo] ?? null) !== null, 'anexo apagado volta com apagado_em');
    rmdir($pasta);
});

teste('criar anexo pela sync e recusado com criacao_nao_permitida', function () {
    $db = testDb();
    $sync = new Sync($db);
    $r = $sync->enviar([sincMudanca('anexos', '88888888-8888-4888-8888-888888888888', ['assunto_id' => SYNC_ASSUNTO])]);
    igual('criacao_nao_permitida', $r['rejeitados'][0]['codigo']);
});

teste('ordem do assunto e gravada e devolvida', function () {
    $sync = new Sync(testDb());
    $sync->enviar([sincMudanca('assuntos', SYNC_ASSUNTO, ['materia_id' => SYNC_MATERIA, 'titulo' => 'CSS', 'ordem' => 2])]);
    $linhas = array_column($sync->puxar(0)['mudancas']['assuntos'], 'ordem', 'id');
    igual(2, (int) $linhas[SYNC_ASSUNTO]);
});

teste('reordenar assunto sobe o rev mas nao muda atualizado_em', function () {
    $db = testDb();
    $sync = new Sync($db);
    $sync->enviar([sincMudanca('assuntos', SYNC_ASSUNTO, ['materia_id' => SYNC_MATERIA, 'titulo' => 'CSS'])]);
    $db->pdo()->exec('UPDATE assuntos SET atualizado_em = 111');
    $antes = (int) $db->pdo()->query('SELECT rev FROM assuntos')->fetchColumn();
    $sync->enviar([sincMudanca('assuntos', SYNC_ASSUNTO, ['ordem' => 3])]);
    $linha = $db->pdo()->query('SELECT * FROM assuntos')->fetch();
    igual(111, (int) $linha['atualizado_em']);
    verdadeiro((int) $linha['rev'] > $antes, 'rev nao subiu');
});
