<?php
// Copie este arquivo para app/config.php e preencha os valores reais.
// app/config.php contém senhas e chaves: nunca envie para o GitHub nem coloque em public/.
return [
    // Banco MySQL da Hostinger (hPanel > Bancos de dados MySQL). Os nomes exatos aparecem na lista do hPanel.
    'banco' => [
        'host' => 'localhost',
        'nome' => 'NOME_DO_BANCO',
        'usuario' => 'USUARIO_DO_BANCO',
        'senha' => 'SENHA_DO_BANCO',
    ],

    // Código para criar a senha na primeira visita. Recomendado: sem ele, quem abrir o endereço antes de você
    // pode criar a senha. Escolha um texto longo e aleatório; o app pede o código na tela "Crie sua senha".
    // Depois que a senha existe, ele não é mais usado.
    'SETUP_TOKEN' => '',

    // Desenvolvimento local sem MySQL (opcional). Com DB_DRIVER => 'sqlite', 'banco' é ignorado.
    // O arquivo é criado e recebe o schema na primeira conexão. Nunca use em produção.
    // 'DB_DRIVER' => 'sqlite',
    // 'DB_ARQUIVO' => __DIR__ . '/../dados-dev.sqlite',

    // IA (transcrição das prints pelo cron). Chave da Groq: cole a sua aqui. Nunca compartilhe este arquivo.
    'GROQ_KEY' => '',
    'GROQ_MODELO' => 'qwen/qwen3.8-27b',
    // Fallback opcional: deixe vazio para desligar o Gemini.
    'GEMINI_KEY' => '',
    'GEMINI_MODELO' => '',
    // Pedidos por dia antes de parar (cota gratuita de referência ~1.000/dia).
    'IA_LIMITE_DIA' => 900,
    // Orçamento de tokens por minuto (cota de referência ~8.000/min).
    'IA_TOKENS_MIN' => 6000,

    // Pasta das prints enviadas. Deixe comentado para usar app/dados/prints (fica fora de public/).
    // 'PASTA_PRINTS' => '/home/USUARIO/estudos-dados/prints',
    // 'PASTA_BAU' => '/home/USUARIO/estudos-dados/bau', // fotos e PDFs do Baú
    // 'PASTA_ANEXOS' => '/home/USUARIO/estudos-dados/anexos', // PDFs anexados aos assuntos
];
