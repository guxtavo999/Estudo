<?php
declare(strict_types=1);

namespace Ia;

require_once __DIR__ . '/Cliente.php';
require_once __DIR__ . '/Groq.php';
require_once __DIR__ . '/Gemini.php';
require_once __DIR__ . '/Roteador.php';

// Monta a IA a partir de app/config.php. Cron e rotas usam a mesma montagem.
final class Fabrica
{
    // Null sem GROQ_KEY: quem chama decide a resposta (cron sai com erro, rota devolve 503).
    public static function roteador(array $config, \Db $db): ?Roteador
    {
        if (empty($config['GROQ_KEY'])) {
            return null;
        }
        return new Roteador(
            $db,
            new Groq($config['GROQ_KEY'], $config['GROQ_MODELO'] ?? 'qwen/qwen3.8-27b'),
            self::gemini($config),
            (int) ($config['IA_LIMITE_DIA'] ?? 900),
            (int) ($config['IA_TOKENS_MIN'] ?? 6000),
        );
    }

    // Gemini opcional: null quando GEMINI_KEY está vazia.
    public static function gemini(array $config): ?Gemini
    {
        if (empty($config['GEMINI_KEY'])) {
            return null;
        }
        return new Gemini($config['GEMINI_KEY'], $config['GEMINI_MODELO'] ?: 'gemini-2.5-flash');
    }
}
