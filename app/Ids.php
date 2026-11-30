<?php
declare(strict_types=1);

// Identificadores de linhas sincronizadas: UUID (36 caracteres) ou 32 hexadecimais.
final class Ids
{
    public static function valido(string $id): bool
    {
        return (bool) preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $id)
            || (bool) preg_match('/^[0-9a-f]{32}$/i', $id);
    }
}
