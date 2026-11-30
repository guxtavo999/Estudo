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
