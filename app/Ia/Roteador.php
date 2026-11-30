<?php
declare(strict_types=1);

namespace Ia;

require_once __DIR__ . '/Cliente.php';
require_once __DIR__ . '/Groq.php';
require_once __DIR__ . '/Gemini.php';
require_once __DIR__ . '/../Db.php';

// Estimativa de tokens de um pedido com uma imagem: 2.048 (imagem) + 300 (prompt) + 1.000 (saída).
const TOKENS_POR_PRINT = 3348;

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

// Groq primeiro; Gemini como fallback quando existir. Protege a cota gratuita pelo contador diário (IA_LIMITE_DIA).
final class Roteador implements IaCliente
{
    /** @var callable(): int */
    private $relogio;
    private Orcamento $orcamento;

    public function __construct(
        private \Db $db,
        private IaCliente $groq,
        private ?IaCliente $gemini,
        private int $limiteDia,
        int $limiteTokensMin,
        ?callable $relogio = null,
    ) {
        $this->relogio = $relogio ?? fn(): int => (int) floor(microtime(true) * 1000);
        $this->orcamento = new Orcamento($db, $limiteTokensMin, $this->relogio);
    }

    // IA_LIMITE_DIA bloqueia todos os provedores. uso_ia.esgotado = Groq esgotado hoje: pula o Groq e usa o Gemini, se houver.
    public function conversar(array $mensagens, array $imagens = [], bool $json = false, int $maxTokens = 1000, int $timeoutSeg = 30): string
    {
        $dia = gmdate('Y-m-d', intdiv(($this->relogio)(), 1000));
        $uso = $this->contarPedido($dia);
        if ($uso['pedidos'] > $this->limiteDia) {
            throw new IaLimite(true, 0);
        }

        if ($uso['esgotado'] === 0) {
            try {
                return $this->groq->conversar($mensagens, $imagens, $json, $maxTokens, $timeoutSeg);
            } catch (IaLimite | IaErro $e) {
                if ($e instanceof IaLimite && $e->diario) {
                    $this->marcarEsgotado($dia);
                }
                if ($this->gemini === null) {
                    throw $e;
                }
            }
        }
        if ($this->gemini === null) {
            throw new IaLimite(true, 0);
        }
        return $this->gemini->conversar($mensagens, $imagens, $json, $maxTokens, $timeoutSeg);
    }

    public function podeGastar(int $tokens): bool
    {
        return $this->orcamento->podeGastar($tokens);
    }

    // Soma 1 pedido ao dia e devolve a linha atual (pedidos antes do incremento ficam em pedidos - 1).
    private function contarPedido(string $dia): array
    {
        $pdo = $this->db->pdo();
        return $this->db->transacao(function () use ($pdo, $dia) {
            $st = $pdo->prepare('SELECT pedidos, esgotado FROM uso_ia WHERE dia = ?');
            $st->execute([$dia]);
            $linha = $st->fetch();
            if ($linha === false) {
                $pdo->prepare('INSERT INTO uso_ia (dia, pedidos, esgotado) VALUES (?, 1, 0)')->execute([$dia]);
                return ['pedidos' => 1, 'esgotado' => 0];
            }
            $pdo->prepare('UPDATE uso_ia SET pedidos = pedidos + 1 WHERE dia = ?')->execute([$dia]);
            return ['pedidos' => (int) $linha['pedidos'] + 1, 'esgotado' => (int) $linha['esgotado']];
        });
    }

    private function marcarEsgotado(string $dia): void
    {
        $this->db->pdo()->prepare('UPDATE uso_ia SET esgotado = 1 WHERE dia = ?')->execute([$dia]);
    }
}
