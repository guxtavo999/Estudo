<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/Texto.php';

teste('normalizar tira acento e caixa', function () {
    igual('objecao', Texto::normalizar('Objeção'));
    igual('ingles', Texto::normalizar('INGLÊS'));
});

teste('normalizar colapsa espaços e não troca plural', function () {
    igual('a b c', Texto::normalizar("  a \t b\n c  "));
    igual('objecoes', Texto::normalizar('objeções'));
});
