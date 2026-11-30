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

    // IA (transcrição das prints pelo cron). Chaves só aqui, nunca em public/ nem em respostas da API.
    'GROQ_KEY' => '',
    'GROQ_MODELO' => 'qwen/qwen3.8-27b',
    // Fallback opcional: vazio desliga o Gemini.
    'GEMINI_KEY' => '',
    'GEMINI_MODELO' => 'gemini-2.5-flash',
    // Pedidos por dia antes de parar (cota gratuita de referência ~1.000/dia).
    'IA_LIMITE_DIA' => 900,
    // Orçamento de tokens por minuto (cota de referência ~8.000/min).
    'IA_TOKENS_MIN' => 6000,
];
