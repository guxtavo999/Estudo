<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/Auth.php';
require_once __DIR__ . '/../../app/Roteador.php';

teste('GET nao exige cabecalho X-Estudos', function () {
    exigirCabecalho('GET', null);
    verdadeiro(true);
});

teste('POST sem X-Estudos: 403 cabecalho_ausente', function () {
    try {
        exigirCabecalho('POST', null);
        throw new FalhaDeTeste('deveria recusar');
    } catch (HttpErro $e) {
        igual(403, $e->status);
        igual('cabecalho_ausente', $e->codigo);
    }
});

teste('POST com X-Estudos diferente de 1 e recusado', function () {
    lanca(HttpErro::class, fn() => exigirCabecalho('POST', '0'));
});

teste('POST com X-Estudos: 1 passa', function () {
    exigirCabecalho('POST', '1');
    verdadeiro(true);
});

teste('exigirSessao sem cookie: 401 sem_sessao', function () {
    $auth = new Auth(testDb());
    try {
        exigirSessao($auth, null);
        throw new FalhaDeTeste('deveria recusar');
    } catch (HttpErro $e) {
        igual(401, $e->status);
        igual('sem_sessao', $e->codigo);
    }
});

teste('exigirSessao com token invalido: 401', function () {
    $auth = new Auth(testDb());
    lanca(HttpErro::class, fn() => exigirSessao($auth, str_repeat('b', 64)));
});

teste('exigirSessao com token valido passa', function () {
    $auth = new Auth(testDb());
    $token = $auth->definirSenha('senha-boa-1');
    exigirSessao($auth, $token);
    verdadeiro(true);
});

teste('Roteador resolve rota com parametro nomeado', function () {
    $r = new Roteador();
    $r->rota('GET', 'materias/(?P<id>[^/]+)', fn() => null, true);
    $achado = $r->resolver('GET', 'materias/abc');
    verdadeiro($achado !== null, 'deveria achar');
    igual('abc', $achado['params']['id']);
    igual(true, $achado['sessao']);
});

teste('Roteador devolve null para metodo diferente ou caminho desconhecido', function () {
    $r = new Roteador();
    $r->rota('POST', 'entrar', fn() => null, false);
    igual(null, $r->resolver('GET', 'entrar'));
    igual(null, $r->resolver('POST', 'entrar/extra'));
});

teste('separarCaminhoApi acha a base da pasta e a rota', function () {
    igual(['base' => '/estudos/public', 'rota' => 'estado'], separarCaminhoApi('/estudos/public/api/estado'));
    igual(['base' => '', 'rota' => 'senha'], separarCaminhoApi('/api/senha'));
    igual(['base' => '', 'rota' => ''], separarCaminhoApi('/api/'));
    igual(null, separarCaminhoApi('/outra/coisa'));
});

teste('token de instalacao: sem SETUP_TOKEN configurado, nao exige nada', function () {
    exigirTokenDeInstalacao('', null);
    exigirTokenDeInstalacao('', 'qualquer');
    verdadeiro(true);
});

teste('token de instalacao: configurado, recusa ausente, errado e nao-texto com 403', function () {
    foreach ([null, '', 'errado', 123, ['segredo-123']] as $recebido) {
        try {
            exigirTokenDeInstalacao('segredo-123', $recebido);
        } catch (HttpErro $e) {
            igual('token_instalacao', $e->codigo);
            igual(403, $e->status);
            continue;
        }
        throw new FalhaDeTeste('deveria recusar ' . var_export($recebido, true));
    }
});

teste('token de instalacao: configurado, aceita o token certo', function () {
    exigirTokenDeInstalacao('segredo-123', 'segredo-123');
    verdadeiro(true);
});

teste('requisicaoHttps: HTTPS ligado ou proxy avisando https; HTTPS=off e http nao', function () {
    igual(true, requisicaoHttps(['HTTPS' => 'on']));
    igual(true, requisicaoHttps(['HTTP_X_FORWARDED_PROTO' => 'https']));
    igual(false, requisicaoHttps(['HTTPS' => 'off']));
    igual(false, requisicaoHttps(['HTTP_X_FORWARDED_PROTO' => 'http']));
    igual(false, requisicaoHttps([]));
});
