<?php
declare(strict_types=1);

namespace Ia;

require_once __DIR__ . '/Cliente.php';
require_once __DIR__ . '/Groq.php';

// Gemini (fallback). Só é criado quando GEMINI_KEY existe. A chave vai no cabeçalho, nunca na URL.
// HTTP injetado igual ao Groq: buscarHttp(array $pedido): array{status:int, corpo:string, cabecalhos:array<string,string>}.
final class Gemini implements IaCliente
{
    /** @var callable(array): array */
    private $buscarHttp;

    public function __construct(private string $chave, private string $modelo, ?callable $buscarHttp = null)
    {
        $this->buscarHttp = $buscarHttp ?? fn(array $pedido): array => self::enviarPadrao($pedido);
    }

    public function conversar(array $mensagens, array $imagens = [], bool $json = false, int $maxTokens = 1000, int $timeoutSeg = 30): string
    {
        $partes = [];
        foreach ($mensagens as $m) {
            $partes[] = ['text' => (string) ($m['content'] ?? '')];
        }
        foreach ($imagens as $caminho) {
            $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($caminho) ?: 'image/jpeg';
            $partes[] = ['inline_data' => ['mime_type' => $mime, 'data' => base64_encode((string) file_get_contents($caminho))]];
        }
        $config = ['maxOutputTokens' => $maxTokens];
        if ($json) {
            $config['responseMimeType'] = 'application/json';
        }
        $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($this->modelo) . ':generateContent';
        $corpo = ['contents' => [['parts' => $partes]], 'generationConfig' => $config];
        $resposta = ($this->buscarHttp)([
            'url' => $url,
            'cabecalhos' => ['x-goog-api-key: ' . $this->chave, 'Content-Type: application/json'],
            'corpo' => json_encode($corpo, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'timeout' => $timeoutSeg,
        ]);
        return self::interpretar($resposta);
    }

    public static function interpretar(array $resposta): string
    {
        if ($resposta['status'] === 429) {
            throw new IaLimite(false, 0);
        }
        if ($resposta['status'] !== 200) {
            throw new IaErro('O Gemini respondeu com erro ' . $resposta['status'] . '.');
        }
        $dados = json_decode($resposta['corpo'], true);
        $texto = $dados['candidates'][0]['content']['parts'][0]['text'] ?? null;
        if (!is_string($texto)) {
            throw new IaErro('Resposta do Gemini sem texto.');
        }
        return trim($texto);
    }

    private static function enviarPadrao(array $pedido): array
    {
        $ch = curl_init($pedido['url']);
        $opcoesTls = [];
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
        ]);
        $corpo = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $erro = curl_errno($ch) !== 0;
        curl_close($ch);
        if ($corpo === false || $erro) {
            throw new IaErro('Falha de conexão com o Gemini.');
        }
        return ['status' => $status, 'corpo' => (string) $corpo, 'cabecalhos' => []];
    }
}
