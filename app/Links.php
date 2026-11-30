<?php
declare(strict_types=1);

require_once __DIR__ . '/Roteador.php';

// Metadados de links do Baú (título, capa, site). Toda busca passa por enderecoPermitido,
// inclusive em cada redirecionamento; o IP checado é fixado na conexão (CURLOPT_RESOLVE)
// para não haver troca de DNS entre a verificação e o download.
final class Links
{
    private const LIMITE_CORPO = 512 * 1024;
    private const TEMPO_LIMITE_S = 5;
    private const MAX_REDIRECIONAMENTOS = 3;
    private const PORTAS = [80, 443];
    private const TITULO_MAX = 300;

    /** @var callable(string): array{status:int, corpo:string, location?:string} */
    private $buscarHttp;

    public function __construct(?callable $buscarHttp = null)
    {
        $this->buscarHttp = $buscarHttp ?? fn(string $url): array => self::buscarPadrao($url);
    }

    // Só http/https, porta 80/443 e host que resolve somente para IPs públicos.
    public static function enderecoPermitido(string $url): bool
    {
        return self::ipPermitido($url) !== null;
    }

    // Devolve o primeiro IP do host (todos precisam ser públicos) ou null.
    private static function ipPermitido(string $url): ?string
    {
        $partes = parse_url($url);
        if ($partes === false || !isset($partes['scheme'], $partes['host'])) {
            return null;
        }
        if (!in_array(strtolower($partes['scheme']), ['http', 'https'], true)) {
            return null;
        }
        $porta = $partes['port'] ?? (strtolower($partes['scheme']) === 'https' ? 443 : 80);
        if (!in_array($porta, self::PORTAS, true)) {
            return null;
        }
        $host = trim($partes['host'], '[]');
        $filtro = FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE;
        if (filter_var($host, FILTER_VALIDATE_IP) !== false) {
            return filter_var($host, FILTER_VALIDATE_IP, FILTER_VALIDATE_IP | $filtro) !== false ? $host : null;
        }
        $ips = gethostbynamel($host);
        if ($ips === false || $ips === []) {
            return null;
        }
        foreach ($ips as $ip) {
            if (filter_var($ip, FILTER_VALIDATE_IP, $filtro) === false) {
                return null;
            }
        }
        return $ips[0];
    }

    // Título e imagem de uma página. Falha de rede devolve só o site; endereço recusado lança HttpErro.
    public function metadados(string $url): array
    {
        $host = (string) parse_url($url, PHP_URL_HOST);

        // YouTube: só o endpoint oEmbed fixo é consultado; o link do vídeo nunca é buscado.
        if ($this->ehYoutube($host)) {
            return $this->oembedYoutube($url);
        }
        if (!self::enderecoPermitido($url)) {
            throw new HttpErro('Endereço não permitido para buscar informações.', 'url_nao_permitida', 400);
        }

        $atual = $url;
        for ($redir = 0; ; $redir++) {
            $resposta = ($this->buscarHttp)($atual);
            $status = (int) $resposta['status'];
            if ($status >= 300 && $status < 400 && isset($resposta['location'])) {
                if ($redir >= self::MAX_REDIRECIONAMENTOS) {
                    throw new HttpErro('Muitos redirecionamentos.', 'redirecionamentos', 400);
                }
                $destino = self::absoluta($resposta['location'], $atual);
                if ($destino === null || !self::enderecoPermitido($destino)) {
                    throw new HttpErro('Endereço não permitido para buscar informações.', 'url_nao_permitida', 400);
                }
                $atual = $destino;
                continue;
            }
            if ($status !== 200) {
                return ['titulo' => null, 'imagem' => null, 'site' => $host];
            }
            return $this->extrairHtml((string) $resposta['corpo'], $atual, $host);
        }
    }

    private function ehYoutube(string $host): bool
    {
        $h = preg_replace('/^(www|m)\./', '', strtolower($host));
        return $h === 'youtube.com' || $h === 'youtu.be';
    }

    private function oembedYoutube(string $url): array
    {
        $api = 'https://www.youtube.com/oembed?url=' . rawurlencode($url) . '&format=json';
        $meta = ['titulo' => null, 'imagem' => null, 'site' => 'YouTube'];
        try {
            $resposta = ($this->buscarHttp)($api);
        } catch (RuntimeException) {
            return $meta;
        }
        if ((int) $resposta['status'] !== 200) {
            return $meta;
        }
        $dados = json_decode((string) $resposta['corpo'], true);
        if (!is_array($dados)) {
            return $meta;
        }
        if (isset($dados['title']) && is_string($dados['title'])) {
            $meta['titulo'] = self::limparTexto($dados['title']);
        }
        if (isset($dados['thumbnail_url']) && is_string($dados['thumbnail_url'])) {
            $meta['imagem'] = self::imagemValida($dados['thumbnail_url']);
        }
        return $meta;
    }

    private function extrairHtml(string $html, string $pagina, string $host): array
    {
        $html = substr($html, 0, self::LIMITE_CORPO);
        if (!mb_check_encoding($html, 'UTF-8')) {
            $html = mb_convert_encoding($html, 'UTF-8', 'ISO-8859-1');
        }
        $titulo = self::propriedade($html, ['og:title']) ?? self::tagTitle($html);
        $imagem = self::propriedade($html, ['og:image']);
        return [
            'titulo' => $titulo === null ? null : self::limparTexto($titulo),
            'imagem' => $imagem === null ? null : self::imagemValida(self::absoluta($imagem, $pagina) ?? ''),
            'site' => $host,
        ];
    }

    // Conteúdo da primeira meta com property/name igual a um dos nomes.
    private static function propriedade(string $html, array $nomes): ?string
    {
        if (!preg_match_all('/<meta\b[^>]*>/i', $html, $tags)) {
            return null;
        }
        foreach ($tags[0] as $tag) {
            if (!preg_match('/\b(?:property|name)\s*=\s*["\']([^"\']+)["\']/i', $tag, $chave)) {
                continue;
            }
            if (!in_array(strtolower($chave[1]), $nomes, true)) {
                continue;
            }
            if (preg_match('/\bcontent\s*=\s*["\']([^"\']*)["\']/i', $tag, $conteudo)) {
                return html_entity_decode($conteudo[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
            }
        }
        return null;
    }

    private static function tagTitle(string $html): ?string
    {
        return preg_match('/<title\b[^>]*>(.*?)<\/title>/is', $html, $m) ? $m[1] : null;
    }

    // Texto puro: sem tags, entidades decodificadas, espaços colapsados e limite de caracteres.
    private static function limparTexto(string $texto): string
    {
        $puro = html_entity_decode(strip_tags($texto), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $puro = trim((string) preg_replace('/\s+/u', ' ', $puro));
        return mb_substr($puro, 0, self::TITULO_MAX, 'UTF-8');
    }

    // Só http/https absolutos; qualquer outra coisa vira null.
    private static function imagemValida(string $url): ?string
    {
        if ($url === '' || strlen($url) > 2048) {
            return null;
        }
        $esquema = strtolower((string) parse_url($url, PHP_URL_SCHEME));
        return in_array($esquema, ['http', 'https'], true) && parse_url($url, PHP_URL_HOST) ? $url : null;
    }

    // Resolve um caminho/URL relativo contra a página. Null se não der para montar.
    private static function absoluta(string $alvo, string $base): ?string
    {
        if (preg_match('#^https?://#i', $alvo)) {
            return $alvo;
        }
        if (preg_match('#^[a-z][a-z0-9+.-]*:#i', $alvo)) {
            return null; // javascript:, data:, file: etc.
        }
        $b = parse_url($base);
        if (!isset($b['scheme'], $b['host'])) {
            return null;
        }
        $origem = $b['scheme'] . '://' . $b['host'] . (isset($b['port']) ? ':' . $b['port'] : '');
        if (str_starts_with($alvo, '//')) {
            return $b['scheme'] . ':' . $alvo;
        }
        if (str_starts_with($alvo, '/')) {
            return $origem . $alvo;
        }
        $pasta = substr((string) ($b['path'] ?? '/'), 0, (int) strrpos((string) ($b['path'] ?? '/'), '/') + 1);
        return $origem . ($pasta === '' ? '/' : $pasta) . $alvo;
    }

    // Busca real: IP já validado é fixado na conexão; sem redirecionamento automático.
    private static function buscarPadrao(string $url): array
    {
        $ip = self::ipPermitido($url);
        if ($ip === null) {
            throw new RuntimeException('Endereço não permitido.');
        }
        $partes = parse_url($url);
        $porta = $partes['port'] ?? (strtolower($partes['scheme']) === 'https' ? 443 : 80);
        $corpo = '';
        $location = null;

        $ch = curl_init($url);
        $opcoesTls = [];
        // Windows sem bundle de CA: usa o repositório do sistema. A verificação do certificado continua ligada.
        if (defined('CURLSSLOPT_NATIVE_CA')) {
            $opcoesTls[CURLOPT_SSL_OPTIONS] = CURLSSLOPT_NATIVE_CA;
        }
        curl_setopt_array($ch, $opcoesTls + [
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_RESOLVE => [$partes['host'] . ':' . $porta . ':' . $ip],
            CURLOPT_TIMEOUT => self::TEMPO_LIMITE_S,
            CURLOPT_CONNECTTIMEOUT => self::TEMPO_LIMITE_S,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HEADERFUNCTION => function ($ch, string $linha) use (&$location): int {
                if (stripos($linha, 'location:') === 0) {
                    $location = trim(substr($linha, 9));
                }
                return strlen($linha);
            },
            CURLOPT_WRITEFUNCTION => function ($ch, string $dados) use (&$corpo): int {
                $espaco = self::LIMITE_CORPO - strlen($corpo);
                $corpo .= substr($dados, 0, max(0, $espaco));
                return strlen($dados) > $espaco ? 0 : strlen($dados); // 0 interrompe ao passar do limite
            },
        ]);
        $ok = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $errno = curl_errno($ch);
        $erro = curl_error($ch);
        curl_close($ch);
        // 23 (CURLE_WRITE_ERROR) é o corte proposital do limite de 512 KB: não é falha.
        if ($ok === false && $errno !== 23) {
            error_log("links/meta: cURL erro $errno ao buscar $url: $erro");
        }

        $resposta = ['status' => $status, 'corpo' => $corpo];
        if ($location !== null) {
            $resposta['location'] = $location;
        }
        return $resposta;
    }
}
