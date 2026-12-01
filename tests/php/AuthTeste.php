<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/Auth.php';

teste('definirSenha rejeita senha com menos de 8 caracteres', function () {
    $auth = new Auth(testDb());
    lanca(AuthErro::class, fn() => $auth->definirSenha('1234567'));
});

teste('definirSenha so funciona uma vez', function () {
    $auth = new Auth(testDb());
    $auth->definirSenha('senha-boa-1');
    lanca(AuthErro::class, fn() => $auth->definirSenha('outra-senha-2'));
});

teste('temSenha reflete se a senha ja foi definida', function () {
    $auth = new Auth(testDb());
    igual(false, $auth->temSenha(), 'antes de definir');
    $auth->definirSenha('senha-boa-1');
    igual(true, $auth->temSenha(), 'depois de definir');
});

teste('entrar com senha certa devolve token que validar aceita', function () {
    $auth = new Auth(testDb());
    $auth->definirSenha('senha-boa-1');
    $token = $auth->entrar('senha-boa-1', '127.0.0.1');
    verdadeiro($auth->validar($token), 'token recem-emitido deve ser valido');
    igual(64, strlen($token), 'token = 32 bytes em hex');
});

teste('entrar com senha errada lanca AuthErro', function () {
    $auth = new Auth(testDb());
    $auth->definirSenha('senha-boa-1');
    lanca(AuthErro::class, fn() => $auth->entrar('senha-errada', '127.0.0.1'));
});

teste('validar rejeita null e token desconhecido', function () {
    $auth = new Auth(testDb());
    $auth->definirSenha('senha-boa-1');
    verdadeiro(!$auth->validar(null), 'null');
    verdadeiro(!$auth->validar(str_repeat('a', 64)), 'desconhecido');
});

teste('no banco so fica o hash sha256 do token', function () {
    $db = testDb();
    $auth = new Auth($db);
    $auth->definirSenha('senha-boa-1');
    $token = $auth->entrar('senha-boa-1', '127.0.0.1');
    $hashes = $db->pdo()->query('SELECT token_hash FROM sessoes')->fetchAll(PDO::FETCH_COLUMN);
    verdadeiro(in_array(hash('sha256', $token), $hashes, true), 'o hash do token deve estar gravado');
    verdadeiro(!in_array($token, $hashes, true), 'o token em claro nao pode ser gravado');
});

teste('apos 5 erros do mesmo IP, a 6a tentativa (certa) e bloqueada', function () {
    $auth = new Auth(testDb());
    $auth->definirSenha('senha-boa-1');
    for ($i = 0; $i < 5; $i++) {
        lanca(AuthErro::class, fn() => $auth->entrar('errada', '10.0.0.1'));
    }
    try {
        $auth->entrar('senha-boa-1', '10.0.0.1');
        throw new FalhaDeTeste('6a tentativa deveria ser bloqueada');
    } catch (AuthErro $e) {
        igual('Muitas tentativas. Espere 15 minutos.', $e->getMessage());
    }
});

teste('o limite e por IP: outro IP continua podendo entrar', function () {
    $auth = new Auth(testDb());
    $auth->definirSenha('senha-boa-1');
    for ($i = 0; $i < 5; $i++) {
        lanca(AuthErro::class, fn() => $auth->entrar('errada', '10.0.0.1'));
    }
    $token = $auth->entrar('senha-boa-1', '10.0.0.2');
    verdadeiro($auth->validar($token), 'outro IP deve entrar');
});

teste('sairDeTodos invalida todos os tokens', function () {
    $auth = new Auth(testDb());
    $auth->definirSenha('senha-boa-1');
    $t1 = $auth->entrar('senha-boa-1', '127.0.0.1');
    $t2 = $auth->entrar('senha-boa-1', '127.0.0.1');
    $auth->sairDeTodos();
    verdadeiro(!$auth->validar($t1), 't1 deve ser invalido');
    verdadeiro(!$auth->validar($t2), 't2 deve ser invalido');
});

teste('sair invalida apenas o token informado', function () {
    $auth = new Auth(testDb());
    $auth->definirSenha('senha-boa-1');
    $t1 = $auth->entrar('senha-boa-1', '127.0.0.1');
    $t2 = $auth->entrar('senha-boa-1', '127.0.0.1');
    $auth->sair($t1);
    verdadeiro(!$auth->validar($t1), 't1 deve ser invalido');
    verdadeiro($auth->validar($t2), 't2 deve continuar valido');
});

// Relógio fixo para testar a janela de 15 min sem depender do tempo real.
function authNoRelogio(Db $db, int $agora): Auth
{
    return new Auth($db, fn() => $agora);
}

function semearTentativas(Db $db, string $ip, int $em, int $quantidade): void
{
    $st = $db->pdo()->prepare('INSERT INTO tentativas_login (id, ip, em) VALUES (?, ?, ?)');
    for ($i = 0; $i < $quantidade; $i++) {
        $st->execute([bin2hex(random_bytes(16)), $ip, $em]);
    }
}

function contarTentativas(Db $db, string $ip): int
{
    $st = $db->pdo()->prepare('SELECT COUNT(*) FROM tentativas_login WHERE ip = ?');
    $st->execute([$ip]);
    return (int) $st->fetchColumn();
}

teste('5 tentativas em voo (registradas, nao resolvidas) bloqueiam a senha certa', function () {
    $db = testDb();
    $agora = 1700000000000;
    $auth = authNoRelogio($db, $agora);
    $auth->definirSenha('senha-boa-1');
    semearTentativas($db, '10.0.0.5', $agora, 5);
    try {
        $auth->entrar('senha-boa-1', '10.0.0.5');
        throw new FalhaDeTeste('a senha certa deveria ser bloqueada');
    } catch (AuthErro $e) {
        igual('limite_tentativas', $e->codigo);
    }
});

teste('4 falhas previas: a 5a tentativa (certa) entra e remove a propria linha', function () {
    $db = testDb();
    $agora = 1700000000000;
    $auth = authNoRelogio($db, $agora);
    $auth->definirSenha('senha-boa-1');
    semearTentativas($db, '10.0.0.6', $agora - 1000, 4);
    $token = $auth->entrar('senha-boa-1', '10.0.0.6');
    verdadeiro($auth->validar($token), 'deve entrar');
    igual(4, contarTentativas($db, '10.0.0.6'), 'so a linha da tentativa bem-sucedida sai');
});

teste('falhas com mais de 15 min nao contam mais', function () {
    $db = testDb();
    $agora = 1700000000000;
    $auth = authNoRelogio($db, $agora);
    $auth->definirSenha('senha-boa-1');
    semearTentativas($db, '10.0.0.7', $agora - Auth::JANELA_TENTATIVAS_MS - 1, 5);
    $token = $auth->entrar('senha-boa-1', '10.0.0.7');
    verdadeiro($auth->validar($token), 'falhas antigas nao devem bloquear');
});

teste('borda da janela: falha em agora - janela nao conta', function () {
    $db = testDb();
    $agora = 1700000000000;
    $auth = authNoRelogio($db, $agora);
    $auth->definirSenha('senha-boa-1');
    semearTentativas($db, '10.0.0.8', $agora - Auth::JANELA_TENTATIVAS_MS, 5);
    $token = $auth->entrar('senha-boa-1', '10.0.0.8');
    verdadeiro($auth->validar($token), 'exatamente na borda nao conta');
});

teste('borda da janela: falha em agora - janela + 1 ms ainda conta', function () {
    $db = testDb();
    $agora = 1700000000000;
    $auth = authNoRelogio($db, $agora);
    $auth->definirSenha('senha-boa-1');
    semearTentativas($db, '10.0.0.9', $agora - Auth::JANELA_TENTATIVAS_MS + 1, 5);
    lanca(AuthErro::class, fn() => $auth->entrar('senha-boa-1', '10.0.0.9'));
});

teste('sequencia real: 5 senhas erradas, a 6a (errada ou certa) cai no limite', function () {
    $auth = new Auth(testDb());
    $auth->definirSenha('senha-boa-1');
    for ($i = 0; $i < 5; $i++) {
        try {
            $auth->entrar('errada', '10.1.1.1');
            throw new FalhaDeTeste("tentativa errada $i deveria falhar");
        } catch (AuthErro $e) {
            igual('senha_incorreta', $e->codigo, "tentativa $i");
            igual('Senha incorreta.', $e->getMessage(), "tentativa $i");
        }
    }
    foreach (['errada', 'senha-boa-1'] as $senha) {
        try {
            $auth->entrar($senha, '10.1.1.1');
            throw new FalhaDeTeste("6a tentativa ($senha) deveria ser bloqueada");
        } catch (AuthErro $e) {
            igual('limite_tentativas', $e->codigo, "6a tentativa ($senha)");
            igual('Muitas tentativas. Espere 15 minutos.', $e->getMessage(), "6a tentativa ($senha)");
        }
    }
});

teste('sucesso apaga so a propria linha; tentativas concorrentes do mesmo ms ficam', function () {
    $db = testDb();
    $agora = 1700000000000;
    $auth = authNoRelogio($db, $agora);
    $auth->definirSenha('senha-boa-1');
    semearTentativas($db, '10.2.2.2', $agora, 3);
    $auth->entrar('senha-boa-1', '10.2.2.2');
    igual(3, contarTentativas($db, '10.2.2.2'), 'as 3 do mesmo ms devem continuar');
});

teste('IPv6 do mesmo /64 conta como um so IP no limite de tentativas', function () {
    $auth = new Auth(testDb());
    $auth->definirSenha('senha-boa-1');
    for ($i = 1; $i <= 5; $i++) {
        lanca(AuthErro::class, fn() => $auth->entrar('errada', "2001:db8:1:2::$i"));
    }
    try {
        $auth->entrar('senha-boa-1', '2001:db8:1:2:ffff::99');
        throw new FalhaDeTeste('outro endereco do mesmo /64 deveria ser bloqueado');
    } catch (AuthErro $e) {
        igual('limite_tentativas', $e->codigo);
    }
});

teste('chaveIp agrupa IPv6 por /64 e mantem IPv4', function () {
    igual('10.0.0.1', Auth::chaveIp('10.0.0.1'));
    igual('2001:db8:1:2::/64', Auth::chaveIp('2001:db8:1:2:abcd::1'));
    igual('2001:db8:1:2::/64', Auth::chaveIp('2001:0db8:0001:0002:0:0:0:9'));
    igual('lixo', Auth::chaveIp('lixo'));
});

teste('limite global: muitas falhas de IPs diferentes bloqueiam novas tentativas', function () {
    $auth = new Auth(testDb());
    $auth->definirSenha('senha-boa-1');
    for ($i = 1; $i <= Auth::MAX_TENTATIVAS_GLOBAL; $i++) {
        lanca(AuthErro::class, fn() => $auth->entrar('errada', "198.51.100.$i"));
    }
    try {
        $auth->entrar('senha-boa-1', '203.0.113.7');
        throw new FalhaDeTeste('tentativa de IP novo deveria ser bloqueada pelo limite global');
    } catch (AuthErro $e) {
        igual('limite_tentativas', $e->codigo);
    }
});

teste('chaveIp trata IPv4 mapeado em IPv6 como o proprio IPv4', function () {
    igual('1.2.3.4', Auth::chaveIp('::ffff:1.2.3.4'));
    igual('5.6.7.8', Auth::chaveIp('::ffff:5.6.7.8'));
});

teste('tentativa recusada pelo limite nao conta: o bloqueio acaba 15 min apos a ultima falha real', function () {
    $agora = 1_000_000_000;
    $db = testDb();
    $auth = new Auth($db, function () use (&$agora) { return $agora; });
    $auth->definirSenha('senha-boa-1');
    for ($i = 0; $i < 5; $i++) {
        lanca(AuthErro::class, fn() => $auth->entrar('errada', '10.9.9.9'));
    }
    // Insistir durante o bloqueio não pode estender o bloqueio.
    for ($m = 1; $m <= 14; $m++) {
        $agora += 60 * 1000;
        lanca(AuthErro::class, fn() => $auth->entrar('errada', '10.9.9.9'));
    }
    $agora += 2 * 60 * 1000; // 16 min depois das 5 falhas reais
    $token = $auth->entrar('senha-boa-1', '10.9.9.9');
    verdadeiro($auth->validar($token), 'deveria entrar depois da janela');
});

teste('tentativas fora da janela sao apagadas', function () {
    $agora = 1_000_000_000;
    $db = testDb();
    $auth = new Auth($db, function () use (&$agora) { return $agora; });
    $auth->definirSenha('senha-boa-1');
    lanca(AuthErro::class, fn() => $auth->entrar('errada', '10.8.8.8'));
    $agora += Auth::JANELA_TENTATIVAS_MS + 1;
    lanca(AuthErro::class, fn() => $auth->entrar('errada', '10.8.8.7'));
    igual(1, (int) $db->pdo()->query('SELECT COUNT(*) FROM tentativas_login')->fetchColumn());
});
