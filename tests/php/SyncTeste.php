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

teste('entidade desconhecida lanca SyncErro', function () {
    $sync = new Sync(testDb());
    lanca(SyncErro::class, fn() => $sync->enviar([sincMudanca('usuario', SYNC_MATERIA)]));
});

teste('id com formato invalido lanca SyncErro', function () {
    $sync = new Sync(testDb());
    lanca(SyncErro::class, fn() => $sync->enviar([sincMudanca('materias', 'nao-e-uuid', ['nome' => 'X', 'cor' => '#000000'])]));
});

teste('atividade aceita dia AAAA-MM-DD e rejeita uuid', function () {
    $sync = new Sync(testDb());
    $sync->enviar([sincMudanca('atividade', '2026-11-30')]);
    $ids = array_column($sync->puxar(0)['mudancas']['atividade'], 'id');
    igual(['2026-11-30'], $ids);
    lanca(SyncErro::class, fn() => $sync->enviar([sincMudanca('atividade', SYNC_MATERIA)]));
});

teste('prints nao podem ser criados por enviar', function () {
    $sync = new Sync(testDb());
    lanca(SyncErro::class, fn() => $sync->enviar([sincMudanca('prints', SYNC_NOTA, ['assunto_id' => SYNC_ASSUNTO, 'ordem' => 1])]));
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
