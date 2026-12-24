<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/Db.php';
require_once __DIR__ . '/../../app/Instalador.php';

function sqliteMemoriaInstalador(): PDO
{
    return new PDO('sqlite::memory:', null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
}

function pastaTemporariaInstalador(): string
{
    $pasta = sys_get_temp_dir() . '/estudos-instalador-' . bin2hex(random_bytes(6));
    mkdir($pasta, 0775, true);
    return $pasta;
}

function apagarPastaInstalador(string $pasta): void
{
    foreach (glob($pasta . '/*') ?: [] as $arquivo) {
        unlink($arquivo);
    }
    rmdir($pasta);
}

// Banco criado antes da Tarefa 10: sem uso_ia.esgotado, sem uso_ia_minuto, tentativas_login sem id.
function bancoAntigoInstalador(): PDO
{
    $pdo = sqliteMemoriaInstalador();
    $pdo->exec('CREATE TABLE usuario (id INT PRIMARY KEY, senha_hash VARCHAR(255) NOT NULL, criado_em BIGINT)');
    $pdo->exec('CREATE TABLE uso_ia (dia VARCHAR(10) PRIMARY KEY, pedidos INT NOT NULL DEFAULT 0)');
    $pdo->exec('CREATE TABLE tentativas_login (ip VARCHAR(45) NOT NULL, em BIGINT NOT NULL)');
    return $pdo;
}

teste('banco novo criado pelo schema nao tem migracoes pendentes', function () {
    $pdo = sqliteMemoriaInstalador();
    Db::aplicarSchema($pdo, file_get_contents(__DIR__ . '/../../app/schema.sql'));
    igual([], Instalador::migracoesPendentes($pdo));
});

teste('banco antigo tem as tres migracoes pendentes', function () {
    $pendentes = Instalador::migracoesPendentes(bancoAntigoInstalador());
    igual(['uso_ia.esgotado', 'uso_ia_minuto', 'tentativas_login.id'], array_column($pendentes, 0));
});

teste('aplicar migracoes em banco antigo deixa o esquema completo e idempotente', function () {
    $pdo = bancoAntigoInstalador();
    igual(3, count(Instalador::aplicarMigracoes($pdo)));
    verdadeiro(in_array('esgotado', Instalador::colunas($pdo, 'uso_ia'), true), 'uso_ia sem esgotado');
    verdadeiro(Instalador::tabelaExiste($pdo, 'uso_ia_minuto'), 'uso_ia_minuto ausente');
    verdadeiro(in_array('id', Instalador::colunas($pdo, 'tentativas_login'), true), 'tentativas_login sem id');
    $pdo->exec("INSERT INTO tentativas_login (id, ip, em) VALUES ('a', '1.2.3.4', 1)");
    igual([], Instalador::migracoesPendentes($pdo));
    igual([], Instalador::aplicarMigracoes($pdo));
});

teste('ajustarSchemaMysql marca cada CREATE TABLE e nao mexe nos INSERT', function () {
    $sql = file_get_contents(__DIR__ . '/../../app/schema.sql');
    $ajustado = Instalador::ajustarSchemaMysql($sql);
    $criadas = substr_count($sql, 'CREATE TABLE');
    igual($criadas, substr_count($ajustado, 'DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;'));
    igual(substr_count($sql, 'INSERT INTO'), substr_count($ajustado, 'INSERT INTO'));
    verdadeiro(str_contains($ajustado, "('5f1c0000-0000-4000-8000-000000000003', 3, 0, 0, NULL, 'Inglês', '#ff6b8b', 2);"), 'INSERT alterado');
});

teste('instalar em banco vazio cria esquema e trava', function () {
    $pdo = sqliteMemoriaInstalador();
    $pasta = pastaTemporariaInstalador();
    $sql = file_get_contents(__DIR__ . '/../../app/schema.sql');
    $r = Instalador::instalar($pdo, $sql, $pasta);
    igual(Instalador::CRIADO, $r['resultado']);
    verdadeiro(Instalador::tabelaExiste($pdo, 'usuario'), 'usuario nao criada');
    verdadeiro(Instalador::travado($pasta), 'lock nao criado');
    apagarPastaInstalador($pasta);
});

teste('instalar pela web nao faz nada quando a instalacao esta completa', function () {
    $pdo = sqliteMemoriaInstalador();
    $sql = file_get_contents(__DIR__ . '/../../app/schema.sql');
    Db::aplicarSchema($pdo, $sql);
    $pdo->exec('DROP TABLE uso_ia_minuto');
    $pdo->exec('CREATE TABLE uso_ia_minuto (minuto BIGINT PRIMARY KEY, tokens INT NOT NULL DEFAULT 0)');
    $pasta = pastaTemporariaInstalador();
    $r = Instalador::instalar($pdo, $sql, $pasta, true);
    igual(Instalador::JA_INSTALADO, $r['resultado']);
    igual([], $r['migracoes']);
    apagarPastaInstalador($pasta);
});

teste('instalacao parcial: re-run recria as tabelas que faltam e preserva os dados', function () {
    $pdo = sqliteMemoriaInstalador();
    $pasta = pastaTemporariaInstalador();
    $sql = file_get_contents(__DIR__ . '/../../app/schema.sql');
    Instalador::instalar($pdo, $sql, $pasta);
    $pdo->exec("INSERT INTO materias (id, rev, criado_em, atualizado_em, nome, cor, ordem) VALUES ('extra', 9, 0, 0, 'Extra', '#000000', 9)");
    $pdo->exec('DROP TABLE uso_ia_minuto');
    $pdo->exec('DROP TABLE sessoes');
    $r = Instalador::instalar($pdo, $sql, $pasta);
    igual(Instalador::MIGRADO, $r['resultado']);
    igual([], Instalador::faltantes($pdo));
    verdadeiro(Instalador::tabelaExiste($pdo, 'sessoes'), 'sessoes nao recriada');
    verdadeiro(Instalador::tabelaExiste($pdo, 'uso_ia_minuto'), 'uso_ia_minuto nao recriada');
    igual(4, (int) $pdo->query('SELECT COUNT(*) FROM materias')->fetchColumn(), 'materias preservadas, sem seed duplicado');
    apagarPastaInstalador($pasta);
});

teste('instalacao sem o usuario (interrompida no inicio) e completada sem duplicar seeds', function () {
    $pdo = sqliteMemoriaInstalador();
    $pasta = pastaTemporariaInstalador();
    $sql = file_get_contents(__DIR__ . '/../../app/schema.sql');
    Db::aplicarSchema($pdo, $sql);
    $pdo->exec('DROP TABLE usuario');
    $r = Instalador::instalar($pdo, $sql, $pasta);
    igual(Instalador::MIGRADO, $r['resultado']);
    igual([], Instalador::faltantes($pdo));
    igual(3, (int) $pdo->query('SELECT COUNT(*) FROM materias')->fetchColumn());
    apagarPastaInstalador($pasta);
});

teste('instalar sem flag em banco existente migra', function () {
    $pdo = bancoAntigoInstalador();
    $pasta = pastaTemporariaInstalador();
    $r = Instalador::instalar($pdo, file_get_contents(__DIR__ . '/../../app/schema.sql'), $pasta);
    igual(Instalador::MIGRADO, $r['resultado']);
    igual(3, count($r['migracoes']));
    apagarPastaInstalador($pasta);
});

teste('travado detecta o lock de instalacao', function () {
    $pasta = pastaTemporariaInstalador();
    igual(false, Instalador::travado($pasta));
    Instalador::travar($pasta);
    verdadeiro(Instalador::travado($pasta));
    apagarPastaInstalador($pasta);
});

teste('garantirUtf8mb4 nao faz nada fora do MySQL', function () {
    igual(0, Instalador::garantirUtf8mb4(sqliteMemoriaInstalador()));
});

teste('diagnostico nao vaza a mensagem do PDO (usuario e host do banco)', function () {
    $e = new PDOException("SQLSTATE[HY000] [1045] Access denied for user 'usuario_secreto'@'host-secreto'", 1045);
    $d = Instalador::diagnostico($e);
    verdadeiro(!str_contains($d, 'usuario_secreto') && !str_contains($d, 'host-secreto'), 'vazou: ' . $d);
    verdadeiro(str_contains($d, 'PDOException'), 'sem classe');
});

teste('web em banco parcial nao altera nada e devolve incompleta', function () {
    $pdo = bancoAntigoInstalador();
    $pasta = pastaTemporariaInstalador();
    $r = Instalador::instalar($pdo, file_get_contents(__DIR__ . '/../../app/schema.sql'), $pasta, true);
    igual(Instalador::INCOMPLETA, $r['resultado']);
    igual(3, count(Instalador::migracoesPendentes($pdo)), 'migracoes nao podem ser aplicadas pela web');
    igual(false, Instalador::tabelaExiste($pdo, 'materias'), 'tabela criada pela web');
    igual(false, Instalador::travado($pasta), 'trava criada em instalacao incompleta');
    apagarPastaInstalador($pasta);
});

teste('web em banco vazio instala e grava a trava', function () {
    $pdo = sqliteMemoriaInstalador();
    $pasta = pastaTemporariaInstalador();
    $r = Instalador::instalar($pdo, file_get_contents(__DIR__ . '/../../app/schema.sql'), $pasta, true);
    igual(Instalador::CRIADO, $r['resultado']);
    igual([], Instalador::faltantes($pdo));
    verdadeiro(Instalador::travado($pasta), 'lock nao criado');
    apagarPastaInstalador($pasta);
});

teste('cli em banco parcial repara: migra e cria as tabelas que faltam', function () {
    $pdo = bancoAntigoInstalador();
    $pasta = pastaTemporariaInstalador();
    $r = Instalador::instalar($pdo, file_get_contents(__DIR__ . '/../../app/schema.sql'), $pasta);
    igual(Instalador::MIGRADO, $r['resultado']);
    igual([], Instalador::faltantes($pdo));
    igual([], Instalador::migracoesPendentes($pdo));
    apagarPastaInstalador($pasta);
});

teste('contador recriado parte do maior rev gravado, nao de 3', function () {
    $pdo = sqliteMemoriaInstalador();
    $pasta = pastaTemporariaInstalador();
    $sql = file_get_contents(__DIR__ . '/../../app/schema.sql');
    Db::aplicarSchema($pdo, $sql);
    $pdo->exec("INSERT INTO notas (id, rev, criado_em, atualizado_em, assunto_id, texto, ordem) VALUES ('n40', 40, 0, 0, 'a1', 'x', 0)");
    $pdo->exec('DROP TABLE contador');
    $r = Instalador::instalar($pdo, $sql, $pasta);
    igual(Instalador::MIGRADO, $r['resultado']);
    igual(41, (new Db($pdo))->proximoRev());
    apagarPastaInstalador($pasta);
});

teste('linha id=1 do contador apagada e semeada a partir do maior rev', function () {
    $pdo = sqliteMemoriaInstalador();
    $pasta = pastaTemporariaInstalador();
    $sql = file_get_contents(__DIR__ . '/../../app/schema.sql');
    Db::aplicarSchema($pdo, $sql);
    $pdo->exec("INSERT INTO cards (id, rev, criado_em, atualizado_em, tipo, conteudo, intervalo_dias, repeticoes) VALUES ('c7', 7, 0, 0, 'livre', 'x', 0, 0)");
    $pdo->exec('DELETE FROM contador WHERE id = 1');
    Instalador::instalar($pdo, $sql, $pasta);
    igual(8, (new Db($pdo))->proximoRev());
    apagarPastaInstalador($pasta);
});

// Registra os exec() recebidos, para provar que o caminho web nao executa DDL.
final class PdoEspiao extends PDO
{
    public array $execs = [];

    public function exec(string $statement): int|false
    {
        $this->execs[] = $statement;
        return parent::exec($statement);
    }
}

teste('web em banco parcial nao executa nenhum exec antes de responder incompleta', function () {
    $pdo = new PdoEspiao('sqlite::memory:', null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('CREATE TABLE usuario (id INT PRIMARY KEY, senha_hash VARCHAR(255) NOT NULL, criado_em BIGINT)');
    $pdo->exec('CREATE TABLE uso_ia (dia VARCHAR(10) PRIMARY KEY, pedidos INT NOT NULL DEFAULT 0)');
    $pdo->exec('CREATE TABLE tentativas_login (ip VARCHAR(45) NOT NULL, em BIGINT NOT NULL)');
    $pdo->execs = [];
    $pasta = pastaTemporariaInstalador();
    $r = Instalador::instalar($pdo, file_get_contents(__DIR__ . '/../../app/schema.sql'), $pasta, true);
    igual(Instalador::INCOMPLETA, $r['resultado']);
    igual([], $pdo->execs, 'DDL executado pela web');
    apagarPastaInstalador($pasta);
});

teste('semearContador nunca diminui um contador existente', function () {
    $pdo = sqliteMemoriaInstalador();
    $pasta = pastaTemporariaInstalador();
    $sql = file_get_contents(__DIR__ . '/../../app/schema.sql');
    Db::aplicarSchema($pdo, $sql);
    $pdo->exec("INSERT INTO notas (id, rev, criado_em, atualizado_em, assunto_id, texto, ordem) VALUES ('n40', 40, 0, 0, 'a1', 'x', 0)");
    $pdo->exec('UPDATE contador SET valor = 100 WHERE id = 1');
    $pdo->exec('DROP TABLE uso_ia_minuto');
    $r = Instalador::instalar($pdo, $sql, $pasta);
    igual(Instalador::MIGRADO, $r['resultado']);
    igual(101, (new Db($pdo))->proximoRev());
    apagarPastaInstalador($pasta);
});

teste('banco de antes das categorias do Bau migra: tabela bau_categorias e colunas novas em bau_itens', function () {
    $pdo = sqliteMemoriaInstalador();
    $pasta = pastaTemporariaInstalador();
    Db::aplicarSchema($pdo, file_get_contents(__DIR__ . '/fixtures/schema-antes-categorias.sql'));
    $pdo->exec("INSERT INTO bau_itens (id, rev, tipo, url) VALUES ('item-antigo', 4, 'link', 'https://a.dev')");
    $r = Instalador::instalar($pdo, file_get_contents(__DIR__ . '/../../app/schema.sql'), $pasta);
    igual(Instalador::MIGRADO, $r['resultado']);
    igual([], Instalador::faltantes($pdo));
    igual([], Instalador::migracoesPendentes($pdo));
    $colunas = Instalador::colunas($pdo, 'bau_itens');
    foreach (['categoria_id', 'arquivo', 'arquivo_nome', 'arquivo_mime', 'arquivo_bytes'] as $c) {
        verdadeiro(in_array($c, $colunas, true), "bau_itens sem $c");
    }
    igual('https://a.dev', $pdo->query("SELECT url FROM bau_itens WHERE id = 'item-antigo'")->fetchColumn(), 'item preservado');
    apagarPastaInstalador($pasta);
});

teste('atualizacao automatica: app instalado com banco antigo migra uma vez e grava a marca', function () {
    $pdo = sqliteMemoriaInstalador();
    $pasta = pastaTemporariaInstalador();
    $schema = __DIR__ . '/../../app/schema.sql';
    Db::aplicarSchema($pdo, file_get_contents(__DIR__ . '/fixtures/schema-antes-categorias.sql'));
    igual(false, Instalador::atualizarSeNecessario($pdo, $schema, $pasta), 'sem trava nao mexe');
    Instalador::travar($pasta);
    igual(true, Instalador::atualizarSeNecessario($pdo, $schema, $pasta));
    verdadeiro(Instalador::tabelaExiste($pdo, 'bau_categorias'), 'bau_categorias nao criada');
    verdadeiro(in_array('categoria_id', Instalador::colunas($pdo, 'bau_itens'), true), 'categoria_id ausente');
    igual(1, count(glob($pasta . '/esquema-*.ok')));
    igual(false, Instalador::atualizarSeNecessario($pdo, $schema, $pasta), 'segunda chamada nao faz nada');
    foreach (glob($pasta . '/*') as $a) {
        unlink($a);
    }
    rmdir($pasta);
});

teste('banco de antes dos anexos migra: tabela anexos criada e dados antigos preservados', function () {
    $pdo = sqliteMemoriaInstalador();
    $pasta = pastaTemporariaInstalador();
    Db::aplicarSchema($pdo, file_get_contents(__DIR__ . '/fixtures/schema-antes-categorias.sql'));
    igual(true, in_array('anexos', Instalador::faltantes($pdo), true), 'anexos deveria faltar');
    $pdo->exec("INSERT INTO bau_itens (id, rev, tipo, url) VALUES ('item-antigo', 4, 'link', 'https://a.dev')");
    $r = Instalador::instalar($pdo, file_get_contents(__DIR__ . '/../../app/schema.sql'), $pasta);
    igual(Instalador::MIGRADO, $r['resultado']);
    igual([], Instalador::faltantes($pdo));
    $colunas = Instalador::colunas($pdo, 'anexos');
    foreach (['id', 'rev', 'criado_em', 'atualizado_em', 'apagado_em', 'assunto_id', 'arquivo', 'arquivo_nome', 'arquivo_bytes'] as $c) {
        verdadeiro(in_array($c, $colunas, true), "anexos sem $c");
    }
    igual('https://a.dev', $pdo->query("SELECT url FROM bau_itens WHERE id = 'item-antigo'")->fetchColumn(), 'item preservado');
    apagarPastaInstalador($pasta);
});

teste('anexos esta nas listas de tabelas e de conteudo do instalador', function () {
    verdadeiro(in_array('anexos', Instalador::TABELAS, true), 'TABELAS sem anexos');
    verdadeiro(in_array('anexos', Instalador::TABELAS_CONTEUDO, true), 'TABELAS_CONTEUDO sem anexos');
});

teste('banco sem assuntos.ordem migra e preserva o assunto', function () {
    $pdo = sqliteMemoriaInstalador();
    Db::aplicarSchema($pdo, file_get_contents(__DIR__ . '/fixtures/schema-antes-categorias.sql'));
    $pdo->exec("INSERT INTO assuntos (id, rev, criado_em, materia_id, titulo, etiquetas) VALUES ('a-antigo', 4, 10, 'm1', 'CSS', '[]')");
    verdadeiro(in_array('assuntos.ordem', Instalador::aplicarMigracoes($pdo), true), 'migracao ausente');
    igual(0, (int) $pdo->query("SELECT ordem FROM assuntos WHERE id = 'a-antigo'")->fetchColumn());
    igual([], Instalador::migracoesPendentes($pdo));
});
