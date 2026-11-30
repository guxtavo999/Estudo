<?php
// Copie este arquivo para app/config.php (ignorado pelo git) e preencha com os valores reais.
// Nunca versione app/config.php: ele contém segredos.
return [
    'banco' => [
        'host' => 'localhost',
        'nome' => 'NOME_DO_BANCO',
        'usuario' => 'USUARIO_DO_BANCO',
        'senha' => 'SENHA_DO_BANCO',
    ],

    // Desenvolvimento local sem MySQL (opcional). Com DB_DRIVER => 'sqlite', 'banco' é ignorado.
    // O arquivo é criado e recebe o schema na primeira conexão. Nunca use em produção.
    // 'DB_DRIVER' => 'sqlite',
    // 'DB_ARQUIVO' => __DIR__ . '/../dados-dev.sqlite',
];
