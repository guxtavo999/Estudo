<?php
declare(strict_types=1);

namespace Ia;

// Contrato dos provedores de IA. $imagens = caminhos locais (máx. 3), enviados em base64.
// $timeoutSeg = tempo máximo desta requisição HTTP (o chamador limita pelo orçamento de tempo do cron).
interface IaCliente
{
    public function conversar(array $mensagens, array $imagens = [], bool $json = false, int $maxTokens = 1000, int $timeoutSeg = 30): string;
}

// 429 da IA. $diario = limite do dia (para até o dia seguinte); false = limite por minuto.
final class IaLimite extends \RuntimeException
{
    public function __construct(public bool $diario, public int $esperarSeg = 0)
    {
        parent::__construct($diario ? 'Limite diário da IA atingido.' : 'Limite por minuto da IA atingido.');
    }
}

// Demais falhas do provedor (rede, 5xx, resposta inválida). Mensagem não contém chaves.
final class IaErro extends \RuntimeException
{
}
