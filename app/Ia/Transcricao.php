<?php
declare(strict_types=1);

namespace Ia;

require_once __DIR__ . '/Cliente.php';
require_once __DIR__ . '/Roteador.php';
require_once __DIR__ . '/../Db.php';
require_once __DIR__ . '/../Prints.php';

// Fila de transcrição das prints. Só o cron.php chama processar().
// relogio(): ms epoch. dormir(int $ms): espera (injetável nos testes).
final class Transcricao
{
    private const PROMPT = 'Transcreva todo o texto visível nesta imagem, na ordem de leitura. Mantenha código exatamente como está. Responda só com o texto, sem comentários. Se não houver texto, responda vazio.';
    private const TENTATIVAS_MAX = 3;

    /** @var callable(): int */
    private $relogio;
    /** @var callable(int): void */
    private $dormir;
    private Orcamento $orcamento;
    private \Prints $prints;

    public function __construct(
        private \Db $db,
        private IaCliente $ia,
        string $pastaPrints,
        int $limiteTokensMin = 6000,
        ?callable $relogio = null,
        ?callable $dormir = null,
    ) {
        $this->relogio = $relogio ?? fn(): int => (int) floor(microtime(true) * 1000);
        $this->dormir = $dormir ?? function (int $ms): void {
            usleep($ms * 1000);
        };
        $this->orcamento = new Orcamento($db, $limiteTokensMin, $this->relogio);
        $this->prints = new \Prints($db, $pastaPrints);
    }

    // Transcreve pendentes mais antigas enquanto houver orçamento do minuto e tempo (segundosMax).
    public function processar(int $segundosMax = 50): array
    {
        $feitas = 0;
        $falhas = 0;
        $parou = null;
        $inicio = ($this->relogio)();
        $limiteMs = $segundosMax * 1000;

        if ($this->diarioEsgotado()) {
            return ['feitas' => 0, 'falhas' => 0, 'parouPorLimite' => 'diario'];
        }

        while (($this->relogio)() - $inicio < $limiteMs) {
            $id = $this->proximaPendente();
            if ($id === null) {
                break;
            }
            if (!$this->orcamento->podeGastar(TOKENS_POR_PRINT)) {
                $agora = ($this->relogio)();
                $espera = 60000 - ($agora % 60000);
                if (($agora - $inicio) + $espera > $limiteMs) {
                    $parou = 'minuto';
                    break;
                }
                ($this->dormir)($espera);
                if (($this->relogio)() === $agora) {
                    // Relógio não avançou (sem tempo real): não insiste no mesmo minuto.
                    $parou = 'minuto';
                    break;
                }
                continue;
            }
            try {
                $this->transcreverUma($id);
                $feitas++;
            } catch (IaLimite $e) {
                $parou = $e->diario ? 'diario' : 'minuto';
                if ($e->diario) {
                    $this->marcarDiarioEsgotado();
                }
                break;
            } catch (IaErro) {
                $falhas++;
            }
        }
        return ['feitas' => $feitas, 'falhas' => $falhas, 'parouPorLimite' => $parou];
    }

    // Uma print: sucesso grava o texto; IaErro conta tentativa (3 → falhou) e relança; IaLimite relança sem contar.
    public function transcreverUma(string $printId): void
    {
        $linha = $this->linha($printId);
        if ($linha === null || $linha['apagado_em'] !== null || $linha['transcricao'] !== 'pendente') {
            return;
        }
        try {
            $caminho = $this->prints->caminhoArquivo($printId);
            $texto = $this->ia->conversar([['role' => 'user', 'content' => self::PROMPT]], [$caminho], false, 1000);
        } catch (IaLimite $e) {
            throw $e; // 429 não gasta tokens nem conta tentativa
        } catch (\Throwable $e) {
            $this->orcamento->registrar(TOKENS_POR_PRINT);
            $this->registrarFalha($printId, $linha);
            throw $e instanceof IaErro ? $e : new IaErro('Falha ao transcrever o print.');
        }
        $this->orcamento->registrar(TOKENS_POR_PRINT);
        $this->db->transacao(function () use ($printId, $texto) {
            $rev = $this->db->proximoRev();
            $this->db->pdo()->prepare(
                "UPDATE prints SET texto_extraido = ?, transcricao = 'feita', rev = ?, atualizado_em = ? WHERE id = ?"
            )->execute([$texto, $rev, $this->db->agoraMs(), $printId]);
        });
    }

    private function registrarFalha(string $printId, array $linha): void
    {
        $this->db->transacao(function () use ($printId, $linha) {
            $tentativas = (int) $linha['tentativas'] + 1;
            $estado = $tentativas >= self::TENTATIVAS_MAX ? 'falhou' : 'pendente';
            $rev = $this->db->proximoRev();
            $this->db->pdo()->prepare(
                'UPDATE prints SET tentativas = ?, transcricao = ?, rev = ?, atualizado_em = ? WHERE id = ?'
            )->execute([$tentativas, $estado, $rev, $this->db->agoraMs(), $printId]);
        });
    }

    private function proximaPendente(): ?string
    {
        $st = $this->db->pdo()->query(
            "SELECT id FROM prints WHERE transcricao = 'pendente' AND apagado_em IS NULL ORDER BY criado_em, id LIMIT 1"
        );
        $id = $st->fetchColumn();
        return $id === false ? null : (string) $id;
    }

    private function linha(string $id): ?array
    {
        $st = $this->db->pdo()->prepare('SELECT * FROM prints WHERE id = ?');
        $st->execute([$id]);
        $linha = $st->fetch();
        return $linha === false ? null : $linha;
    }

    private function diarioEsgotado(): bool
    {
        $dia = gmdate('Y-m-d', intdiv(($this->relogio)(), 1000));
        $st = $this->db->pdo()->prepare('SELECT esgotado FROM uso_ia WHERE dia = ?');
        $st->execute([$dia]);
        return (int) $st->fetchColumn() === 1;
    }

    private function marcarDiarioEsgotado(): void
    {
        $dia = gmdate('Y-m-d', intdiv(($this->relogio)(), 1000));
        $pdo = $this->db->pdo();
        $st = $pdo->prepare('UPDATE uso_ia SET esgotado = 1 WHERE dia = ?');
        $st->execute([$dia]);
        if ($st->rowCount() === 0) {
            $pdo->prepare('INSERT INTO uso_ia (dia, pedidos, esgotado) VALUES (?, 0, 1)')->execute([$dia]);
        }
    }
}
