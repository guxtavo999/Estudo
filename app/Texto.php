<?php
declare(strict_types=1);

// Forma canônica de um texto para comparação (dedupe): minúsculas, sem acento, espaços colapsados.
// Espelha normalizar() de public/js/logica/busca.js. Sem Normalizer (extensão intl): mapa explícito de acentos.
final class Texto
{
    private const SEM_ACENTO = [
        'á' => 'a', 'à' => 'a', 'â' => 'a', 'ã' => 'a', 'ä' => 'a',
        'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e',
        'í' => 'i', 'ì' => 'i', 'î' => 'i', 'ï' => 'i',
        'ó' => 'o', 'ò' => 'o', 'ô' => 'o', 'õ' => 'o', 'ö' => 'o',
        'ú' => 'u', 'ù' => 'u', 'û' => 'u', 'ü' => 'u',
        'ç' => 'c', 'ñ' => 'n',
    ];

    public static function normalizar(string $texto): string
    {
        $minusculo = mb_strtolower($texto, 'UTF-8');
        $semAcento = strtr($minusculo, self::SEM_ACENTO);
        return trim((string) preg_replace('/\s+/u', ' ', $semAcento));
    }
}
