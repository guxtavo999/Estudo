<?php
declare(strict_types=1);

// Instalação e migrações aditivas do banco. Funciona com MySQL (Hostinger) e SQLite (testes).
// Idempotente: pode rodar várias vezes. Só cria o esquema se a tabela `usuario` não existir.
final class Instalador
{
    public const TRAVA = 'instalado.lock';

    // Todas as tabelas do schema.sql. Instalação só está completa com todas elas.
    public const TABELAS = [
        'materias', 'assuntos', 'notas', 'prints', 'anexos', 'bau_itens', 'bau_categorias', 'cards', 'atividade',
        'contador', 'usuario', 'sessoes', 'tentativas_login', 'uso_ia', 'uso_ia_minuto',
    ];

    // Tabelas sincronizadas (com coluna rev). O contador semeado começa no maior rev delas.
    public const TABELAS_CONTEUDO = ['materias', 'assuntos', 'notas', 'prints', 'anexos', 'bau_itens', 'bau_categorias', 'cards', 'atividade'];

    // Resultado de instalar(): o que foi feito nesta rodada.
    public const CRIADO = 'criado';
    public const MIGRADO = 'migrado';
    public const JA_INSTALADO = 'ja_instalado';
    // Banco com parte das tabelas: só a linha de comando repara. Nada é alterado.
    public const INCOMPLETA = 'incompleta';

    public static function driver(PDO $pdo): string
    {
        return (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    }

    public static function tabelaExiste(PDO $pdo, string $tabela): bool
    {
        if (self::driver($pdo) === 'sqlite') {
            $st = $pdo->prepare("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?");
        } else {
            $st = $pdo->prepare('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?');
        }
        $st->execute([$tabela]);
        return (int) $st->fetchColumn() > 0;
    }

    public static function colunas(PDO $pdo, string $tabela): array
    {
        if (!self::tabelaExiste($pdo, $tabela)) {
            return [];
        }
        if (self::driver($pdo) === 'sqlite') {
            $linhas = $pdo->query('PRAGMA table_info(' . $tabela . ')')->fetchAll();
            return array_column($linhas, 'name');
        }
        $linhas = $pdo->query('SHOW COLUMNS FROM `' . $tabela . '`')->fetchAll();
        return array_column($linhas, 'Field');
    }

    // Lista das mudanças aditivas que ainda faltam em um banco criado antes de uma versão do schema.
    // Devolve pares [descrição, SQL]. Banco já completo devolve lista vazia.
    public static function migracoesPendentes(PDO $pdo): array
    {
        $pendentes = [];
        if (self::tabelaExiste($pdo, 'uso_ia') && !in_array('esgotado', self::colunas($pdo, 'uso_ia'), true)) {
            $pendentes[] = ['uso_ia.esgotado', 'ALTER TABLE uso_ia ADD COLUMN esgotado INT NOT NULL DEFAULT 0'];
        }
        // Matéria com ícone escolhido pelo usuário (NULL = ícone padrão do app).
        if (self::tabelaExiste($pdo, 'materias') && !in_array('icone', self::colunas($pdo, 'materias'), true)) {
            $pendentes[] = ['materias.icone', 'ALTER TABLE materias ADD COLUMN icone VARCHAR(40) NULL'];
        }
        // Posição do assunto na matéria; 0 em todos os antigos, que seguem pela data de criação.
        if (self::tabelaExiste($pdo, 'assuntos') && !in_array('ordem', self::colunas($pdo, 'assuntos'), true)) {
            $pendentes[] = ['assuntos.ordem', 'ALTER TABLE assuntos ADD COLUMN ordem INT NOT NULL DEFAULT 0'];
        }
        if (!self::tabelaExiste($pdo, 'uso_ia_minuto')) {
            $pendentes[] = ['uso_ia_minuto', 'CREATE TABLE uso_ia_minuto (minuto BIGINT PRIMARY KEY, tokens INT NOT NULL DEFAULT 0)'];
        }
        // tentativas_login é um registro curto de tentativas de senha (janela de minutos).
        // Sem a coluna id, a tabela é recriada: o histórico antigo não tem valor para a segurança.
        if (self::tabelaExiste($pdo, 'tentativas_login') && !in_array('id', self::colunas($pdo, 'tentativas_login'), true)) {
            $pendentes[] = ['tentativas_login.id', 'DROP TABLE tentativas_login; CREATE TABLE tentativas_login (id VARCHAR(36) PRIMARY KEY, ip VARCHAR(45) NOT NULL, em BIGINT NOT NULL)'];
        }
        // Baú: categoria do item e dados do arquivo enviado (tipo 'arquivo'). A tabela bau_categorias
        // é criada por criarTabelasFaltantes (está em TABELAS).
        if (self::tabelaExiste($pdo, 'bau_itens')) {
            $existentes = self::colunas($pdo, 'bau_itens');
            foreach (self::COLUNAS_BAU as $coluna => $tipo) {
                if (!in_array($coluna, $existentes, true)) {
                    $pendentes[] = ["bau_itens.$coluna", "ALTER TABLE bau_itens ADD COLUMN $coluna $tipo"];
                }
            }
        }
        return $pendentes;
    }

    private const COLUNAS_BAU = [
        'categoria_id' => 'VARCHAR(36) NULL',
        'arquivo' => 'VARCHAR(255) NULL',
        'arquivo_nome' => 'VARCHAR(255) NULL',
        'arquivo_mime' => 'VARCHAR(100) NULL',
        'arquivo_bytes' => 'INT NULL',
    ];

    // Converte para utf8mb4 as tabelas do banco que ainda não estão assim (bancos criados antes do ajuste).
    // Só MySQL. Cada tabela é independente: falha de uma não impede as outras. Devolve quantas converteu.
    public static function garantirUtf8mb4(PDO $pdo): int
    {
        if (self::driver($pdo) !== 'mysql') {
            return 0;
        }
        $convertidas = 0;
        $linhas = $pdo->query("SELECT TABLE_NAME AS t, TABLE_COLLATION AS c FROM information_schema.tables WHERE table_schema = DATABASE()")->fetchAll();
        foreach ($linhas as $linha) {
            if (str_starts_with((string) $linha['c'], 'utf8mb4')) {
                continue;
            }
            try {
                $pdo->exec('ALTER TABLE `' . str_replace('`', '``', (string) $linha['t']) . '` CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
                $convertidas++;
            } catch (PDOException) {
                // Segue para a próxima tabela; o app continua, só sem a conversão desta.
            }
        }
        return $convertidas;
    }

    // Aplica as migrações pendentes. Devolve as descrições aplicadas.
    public static function aplicarMigracoes(PDO $pdo): array
    {
        $aplicadas = [];
        foreach (self::migracoesPendentes($pdo) as [$descricao, $sql]) {
            Db::aplicarSchema($pdo, $sql);
            $aplicadas[] = $descricao;
        }
        return $aplicadas;
    }

    // No MySQL, define utf8mb4 em cada CREATE TABLE (o schema.sql fica portátil para SQLite).
    // O fim de CREATE TABLE é sempre "\n);" no schema; INSERT termina na mesma linha com ");".
    public static function ajustarSchemaMysql(string $sql): string
    {
        return preg_replace('/\n\);/', "\n) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;", $sql);
    }

    // Tenta alterar o charset do banco inteiro. Em hospedagem compartilhada pode não ser permitido: segue sem erro.
    public static function tentarCharsetDoBanco(PDO $pdo): bool
    {
        if (self::driver($pdo) !== 'mysql') {
            return false;
        }
        try {
            $nome = (string) $pdo->query('SELECT DATABASE()')->fetchColumn();
            if ($nome === '') {
                return false;
            }
            $pdo->exec('ALTER DATABASE `' . str_replace('`', '``', $nome) . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
            return true;
        } catch (PDOException) {
            return false;
        }
    }

    // Tabelas do schema que ainda não existem no banco.
    public static function faltantes(PDO $pdo): array
    {
        return array_values(array_filter(self::TABELAS, fn(string $t) => !self::tabelaExiste($pdo, $t)));
    }

    // Cria só as tabelas que faltam (e os seeds de tabelas recém-criadas). Não toca no que já existe.
    // Devolve os nomes das tabelas criadas.
    public static function criarTabelasFaltantes(PDO $pdo, string $schemaSql): array
    {
        $criadas = [];
        $semComentarios = preg_replace('/^\s*--.*$/m', '', $schemaSql);
        foreach (explode(';', $semComentarios) as $comando) {
            $comando = trim($comando);
            if (!preg_match('/^(CREATE TABLE|INSERT INTO) (\w+)/', $comando, $m)) {
                continue;
            }
            [, $tipo, $tabela] = $m;
            // O INSERT do contador não roda aqui: ele é semeado por semearContador(), que usa o maior rev.
            if ($tipo === 'CREATE TABLE' && !self::tabelaExiste($pdo, $tabela)) {
                $pdo->exec($comando);
                $criadas[] = $tabela;
            } elseif ($tipo === 'INSERT INTO' && $tabela !== 'contador' && in_array($tabela, $criadas, true)) {
                $pdo->exec($comando);
            }
        }
        return $criadas;
    }

    // Semeia a linha id = 1 do contador quando ela falta (tabela recriada ou linha apagada).
    // Começa em max(3, maior rev já gravado), para proximoRev() nunca reusar um rev que um cliente já recebeu.
    public static function semearContador(PDO $pdo): void
    {
        if (!self::tabelaExiste($pdo, 'contador')) {
            return;
        }
        if ((int) $pdo->query('SELECT COUNT(*) FROM contador WHERE id = 1')->fetchColumn() > 0) {
            return;
        }
        $maior = 3;
        foreach (self::TABELAS_CONTEUDO as $tabela) {
            if (self::tabelaExiste($pdo, $tabela)) {
                $maior = max($maior, (int) $pdo->query('SELECT COALESCE(MAX(rev), 0) FROM ' . $tabela)->fetchColumn());
            }
        }
        $st = $pdo->prepare('INSERT INTO contador (id, valor) VALUES (1, ?)');
        $st->execute([$maior]);
    }

    // Instala, migra ou repara. Banco completo: só aplica migrações aditivas (com $somenteSeNovo, não faz nada).
    // Banco vazio: cria tudo (schema.sql) e grava a trava. Banco parcial (tabela faltando, ex.: instalação
    // interrompida): aplica as migrações e cria só as tabelas que faltam, sem tocar nos dados existentes.
    // Com $somenteSeNovo (web), banco parcial devolve INCOMPLETA sem alterar nada: o reparo é só pela linha de comando.
    public static function instalar(PDO $pdo, string $schemaSql, string $pastaDados, bool $somenteSeNovo = false): array
    {
        $faltam = self::faltantes($pdo);
        if ($faltam === []) {
            if ($somenteSeNovo) {
                return ['resultado' => self::JA_INSTALADO, 'migracoes' => []];
            }
            self::garantirUtf8mb4($pdo);
            self::semearContador($pdo);
            return ['resultado' => self::MIGRADO, 'migracoes' => self::aplicarMigracoes($pdo)];
        }
        $algumaExiste = count($faltam) < count(self::TABELAS);
        if ($somenteSeNovo && $algumaExiste) {
            return ['resultado' => self::INCOMPLETA, 'migracoes' => []];
        }
        if (self::driver($pdo) === 'mysql') {
            self::tentarCharsetDoBanco($pdo);
            $schemaSql = self::ajustarSchemaMysql($schemaSql);
        }
        $migracoes = [];
        if ($algumaExiste) {
            self::garantirUtf8mb4($pdo);
            $migracoes = self::aplicarMigracoes($pdo);
        }
        self::criarTabelasFaltantes($pdo, $schemaSql);
        self::semearContador($pdo);
        if ($algumaExiste) {
            return ['resultado' => self::MIGRADO, 'migracoes' => $migracoes];
        }
        self::travar($pastaDados);
        return ['resultado' => self::CRIADO, 'migracoes' => []];
    }

    // Atualização automática do banco depois de publicar uma versão nova (sem precisar de terminal).
    // Só age em app já instalado (com a trava). Cada versão do schema.sql (pelo hash) roda uma vez:
    // depois fica a marca app/dados/esquema-<hash>.ok e as próximas chamadas só conferem esse arquivo.
    // Devolve true se aplicou algo nesta chamada. Falha é registrada no log e tenta de novo na próxima.
    public static function atualizarSeNecessario(PDO $pdo, string $arquivoSchema, string $pastaDados): bool
    {
        if (!self::travado($pastaDados)) {
            return false;
        }
        $marca = $pastaDados . '/esquema-' . substr((string) md5_file($arquivoSchema), 0, 12) . '.ok';
        if (is_file($marca)) {
            return false;
        }
        $trava = fopen($pastaDados . '/esquema.lock', 'c');
        if ($trava === false) {
            return false;
        }
        try {
            flock($trava, LOCK_EX); // dois pedidos ao mesmo tempo: o segundo espera e encontra a marca
            if (is_file($marca)) {
                return false;
            }
            self::instalar($pdo, (string) file_get_contents($arquivoSchema), $pastaDados);
            if (self::faltantes($pdo) !== [] || self::migracoesPendentes($pdo) !== []) {
                return false;
            }
            foreach (glob($pastaDados . '/esquema-*.ok') ?: [] as $antiga) {
                @unlink($antiga);
            }
            file_put_contents($marca, date('c') . "\n");
            return true;
        } catch (Throwable $e) {
            error_log('Atualização automática do banco falhou: ' . self::diagnostico($e));
            return false;
        } finally {
            flock($trava, LOCK_UN);
            fclose($trava);
        }
    }

    // Trava: cria app/dados/instalado.lock. A instalação pela web só roda sem essa trava.
    public static function travar(string $pastaDados): void
    {
        if (!is_dir($pastaDados)) {
            mkdir($pastaDados, 0775, true);
        }
        file_put_contents($pastaDados . '/' . self::TRAVA, date('c') . "\n");
    }

    public static function travado(string $pastaDados): bool
    {
        return is_file($pastaDados . '/' . self::TRAVA);
    }

    // Texto seguro para o log. Mensagens do PDO podem trazer usuário e host do banco: só entram a classe e o SQLSTATE.
    public static function diagnostico(Throwable $e): string
    {
        if ($e instanceof PDOException) {
            return get_class($e) . ' SQLSTATE=' . (string) $e->getCode();
        }
        return get_class($e);
    }
}
