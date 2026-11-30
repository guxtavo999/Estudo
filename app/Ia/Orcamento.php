<?php
declare(strict_types=1);

namespace Ia;

require_once __DIR__ . '/../Db.php';

// Orçamento de tokens por minuto (uso_ia_minuto). relogio(): ms epoch.
final class Orcamento
{
    /** @var callable(): int */
    private $relogio;

    public function __construct(private \Db $db, private int $limiteMin, ?callable $relogio = null)
    {
        $this->relogio = $relogio ?? fn(): int => (int) floor(microtime(true) * 1000);
    }

    public function minutoAtual(): int
    {
        return intdiv(($this->relogio)(), 60000);
    }

    public function gastoNoMinuto(): int
    {
        $st = $this->db->pdo()->prepare('SELECT tokens FROM uso_ia_minuto WHERE minuto = ?');
        $st->execute([$this->minutoAtual()]);
        $valor = $st->fetchColumn();
        return $valor === false ? 0 : (int) $valor;
    }

    public function podeGastar(int $tokens): bool
    {
        return $this->gastoNoMinuto() + $tokens <= $this->limiteMin;
    }

    public function registrar(int $tokens): void
    {
        $minuto = $this->minutoAtual();
        $pdo = $this->db->pdo();
        $this->db->transacao(function () use ($pdo, $minuto, $tokens) {
            $st = $pdo->prepare('UPDATE uso_ia_minuto SET tokens = tokens + ? WHERE minuto = ?');
            $st->execute([$tokens, $minuto]);
            if ($st->rowCount() === 0) {
                $pdo->prepare('INSERT INTO uso_ia_minuto (minuto, tokens) VALUES (?, ?)')->execute([$minuto, $tokens]);
            }
        });
    }
}
