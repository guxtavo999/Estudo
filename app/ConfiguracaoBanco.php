<?php
declare(strict_types=1);

// Decisão pura sobre a configuração: há banco configurado (MySQL ou SQLite de desenvolvimento)?
final class ConfiguracaoBanco
{
    public static function bancoConfigurado(array $config): bool
    {
        if (($config['DB_DRIVER'] ?? 'mysql') === 'sqlite') {
            return is_string($config['DB_ARQUIVO'] ?? null) && $config['DB_ARQUIVO'] !== '';
        }
        return !empty($config['banco']);
    }
}
