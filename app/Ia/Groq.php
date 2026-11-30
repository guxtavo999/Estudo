<?php
declare(strict_types=1);

namespace Ia;

require_once __DIR__ . '/Cliente.php';

// Groq (API compatível com OpenAI). O HTTP é injetado: buscarHttp(array $pedido): array{status:int, corpo:string, cabecalhos:array<string,string>}.
final class Groq implements IaCliente
{
    public const URL = 'https://api.groq.com/openai/v1/chat/completions';

    /** @var callable(array): array */
    private $buscarHttp;

    public function __construct(private string $chave, private string $modelo, ?callable $buscarHttp = null)
    {
        $this->buscarHttp = $buscarHttp ?? fn(array $pedido): array => self::enviarPadrao($pedido);
    }

    public function conversar(array $mensagens, array $imagens = [], bool $json = false, int $maxTokens = 1000, int $timeoutSeg = 30): string
    {
        $corpo = ['model' => $this->modelo, 'messages' => self::montarMensagens($mensagens, $imagens), 'max_tokens' => $maxTokens];
        if ($json) {
            $corpo['response_format'] = ['type' => 'json_object'];
        }
        $resposta = ($this->buscarHttp)([
            'url' => self::URL,
            'cabecalhos' => ['Authorization: Bearer ' . $this->chave, 'Content-Type: application/json'],
            'corpo' => json_encode($corpo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'timeout' => $timeoutSeg,
        ]);
        return self::interpretar($resposta);
    }

    // Mensagens de texto e, na última do usuário, as imagens em data URI base64.
    public static function montarMensagens(array $mensagens, array $imagens): array
    {
        if ($imagens === []) {
            return $mensagens;
        }
        $partes = [];
        foreach ($imagens as $caminho) {
            $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($caminho) ?: 'image/jpeg';
            $dados = base64_encode((string) file_get_contents($caminho));
            $partes[] = ['type' => 'image_url', 'image_url' => ['url' => "data:$mime;base64,$dados"]];
        }
        $ultima = array_pop($mensagens);
        $partes[] = ['type' => 'text', 'text' => (string) ($ultima['content'] ?? '')];
        $mensagens[] = ['role' => $ultima['role'] ?? 'user', 'content' => $partes];
        return $mensagens;
    }

    public static function interpretar(array $resposta): string
    {
        $status = $resposta['status'];
        if ($status === 429) {
            throw self::limite($resposta['cabecalhos'] ?? []);
        }
        if ($status !== 200) {
            throw new IaErro("A IA respondeu com erro $status.");
        }
        $dados = json_decode($resposta['corpo'], true);
        $texto = $dados['choices'][0]['message']['content'] ?? null;
        if (!is_string($texto)) {
            throw new IaErro('Resposta da IA sem texto.');
        }
        return trim($texto);
    }

    // Diário se retry-after > 120 s ou se o contador diário de pedidos zerou.
    public static function limite(array $cabecalhos): IaLimite
    {
        $cab = array_change_key_case($cabecalhos, CASE_LOWER);
        $espera = (int) ($cab['retry-after'] ?? 0);
        $restantes = isset($cab['x-ratelimit-remaining-requests']) ? (int) $cab['x-ratelimit-remaining-requests'] : null;
        $diario = $espera > 120 || $restantes === 0;
        return new IaLimite($diario, $espera);
    }

    private static function enviarPadrao(array $pedido): array
    {
        $ch = curl_init($pedido['url']);
        $cabecalhos = [];
        $opcoesTls = [];
        // Windows sem bundle de CA: usa o repositório do sistema. A verificação do certificado continua ligada.
        if (defined('CURLSSLOPT_NATIVE_CA')) {
            $opcoesTls[CURLOPT_SSL_OPTIONS] = CURLSSLOPT_NATIVE_CA;
        }
        curl_setopt_array($ch, $opcoesTls + [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $pedido['corpo'],
            CURLOPT_HTTPHEADER => $pedido['cabecalhos'],
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_TIMEOUT => (int) ($pedido['timeout'] ?? 30),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HEADERFUNCTION => function ($ch, string $linha) use (&$cabecalhos): int {
                if (str_contains($linha, ':')) {
                    [$nome, $valor] = explode(':', $linha, 2);
                    $cabecalhos[strtolower(trim($nome))] = trim($valor);
                }
                return strlen($linha);
            },
        ]);
        $corpo = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $erro = curl_errno($ch) !== 0;
        curl_close($ch);
        if ($corpo === false || $erro) {
            throw new IaErro('Falha de conexão com a IA.');
        }
        return ['status' => $status, 'corpo' => (string) $corpo, 'cabecalhos' => $cabecalhos];
    }
}
