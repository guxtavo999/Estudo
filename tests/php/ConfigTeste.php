<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/ConfiguracaoBanco.php';

teste('banco MySQL configurado vale', function () {
    verdadeiro(ConfiguracaoBanco::bancoConfigurado(['banco' => ['host' => 'h']]));
});

teste('sem banco nem sqlite nao vale', function () {
    verdadeiro(!ConfiguracaoBanco::bancoConfigurado([]));
});

teste('sqlite com DB_ARQUIVO vale mesmo sem bloco banco', function () {
    verdadeiro(ConfiguracaoBanco::bancoConfigurado(['DB_DRIVER' => 'sqlite', 'DB_ARQUIVO' => '/x.sqlite']));
});

teste('sqlite sem DB_ARQUIVO nao vale', function () {
    verdadeiro(!ConfiguracaoBanco::bancoConfigurado(['DB_DRIVER' => 'sqlite']));
});
