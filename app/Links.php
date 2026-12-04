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

    // Forma numérica sem ser IP válido (2130706433, 0x7f000001, 0177.0.0.1): recusada.
    private const FORMA_NUMERICA = '/^(0x[0-9a-f]*|[0-9]+)(\.(0x[0-9a-f]*|[0-9]+))*\.?$/i';

    /** @var callable(string, string): array{status:int, corpo:string, location?:string} */
    private $buscarHttp;
    /** @var callable(string): string[] */
    private $resolver;

    // buscarHttp(url, ip): ip já validado, fixado na conexão. resolver(host): endereços do host.
    /** @var callable(string): void */
    private $registrar;

    // registrar(mensagem): onde as falhas de busca são registradas (padrão: error_log).
    public function __construct(?callable $buscarHttp = null, ?callable $resolver = null, ?callable $registrar = null)
    {
        $this->buscarHttp = $buscarHttp ?? fn(string $url, string $ip): array => self::buscarPadrao($url, $ip);
        $this->resolver = $resolver ?? fn(string $host): array => self::resolverPadrao($host);
        $this->registrar = $registrar ?? fn(string $mensagem): bool => error_log($mensagem);
    }

    // Só http/https, sem usuário e senha, porta 80/443 e host que resolve somente para IPs públicos.
    public static function enderecoPermitido(string $url, ?callable $resolver = null): bool
    {
        return self::ipPermitido($url, $resolver) !== null;
    }

    // Devolve o primeiro IP do host (todos os endereços precisam ser públicos) ou null.
    private static function ipPermitido(string $url, ?callable $resolver = null): ?string
    {
        $partes = parse_url($url);
        if ($partes === false || !isset($partes['scheme'], $partes['host'])) {
            return null;
        }
        if (isset($partes['user']) || isset($partes['pass'])) {
            return null;
        }
        $esquema = strtolower($partes['scheme']);
        if (!in_array($esquema, ['http', 'https'], true)) {
            return null;
        }
        $porta = $partes['port'] ?? ($esquema === 'https' ? 443 : 80);
        if (!in_array($porta, self::PORTAS, true)) {
            return null;
        }
        $host = trim($partes['host'], '[]');
        if (filter_var($host, FILTER_VALIDATE_IP) !== false) {
            return self::ipPublico($host) ? $host : null;
        }
        if (preg_match(self::FORMA_NUMERICA, $host)) {
            return null;
        }
        $ips = ($resolver ?? fn(string $h): array => self::resolverPadrao($h))($host);
        if (!is_array($ips) || $ips === []) {
            return null;
        }
        foreach ($ips as $ip) {
            if (!is_string($ip) || !self::ipPublico($ip)) {
                return null;
            }
        }
        return $ips[0];
    }

    // IPv4 e IPv6 de um host: A via gethostbynamel, AAAA via dns_get_record quando disponível.
    // A checagem de AAAA depende de dns_get_record: confiável no Linux (produção), mas pode
    // não devolver nada no Windows (desenvolvimento). Ali só os endereços A são verificados.
    private static function resolverPadrao(string $host): array
    {
        $ips = @gethostbynamel($host) ?: [];
        $registros = @dns_get_record($host, DNS_AAAA);
        if (is_array($registros)) {
            foreach ($registros as $registro) {
                if (isset($registro['ipv6'])) {
                    $ips[] = $registro['ipv6'];
                }
            }
        }
        return $ips;
    }

    // Endereço público? Recusa loopback, não especificado, privado, link-local, reservado
    // e IPv4 embutido em IPv6 (mapeado ::ffff:, NAT64 64:ff9b::).
    private static function ipPublico(string $ip): bool
    {
        if (!str_contains($ip, ':')) {
            // O filtro do PHP não cobre 100.64.0.0/10 (CGNAT, rede interna de provedores).
            $long = ip2long($ip);
            if ($long !== false && ($long & 0xFFC00000) === 0x64400000) {
                return false;
            }
            return filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false;
        }
        $bin = @inet_pton($ip);
        if ($bin === false || strlen($bin) !== 16) {
            return false;
        }
        if (substr($bin, 0, 12) === str_repeat("\0", 10) . "\xff\xff") {
            return self::ipPublico(inet_ntop(substr($bin, 12)));
        }
        if (substr($bin, 0, 12) === "\x00\x64\xff\x9b" . str_repeat("\0", 8)) {
            return self::ipPublico(inet_ntop(substr($bin, 12)));
        }
        if ($bin === str_repeat("\0", 16) || $bin === str_repeat("\0", 15) . "\x01") {
            return false; // :: e ::1
        }
        $b0 = ord($bin[0]);
        $b1 = ord($bin[1]);
        if (($b0 & 0xfe) === 0xfc) {
            return false; // fc00::/7 (locais únicos)
        }
        if ($b0 === 0xfe && ($b1 & 0xc0) === 0x80) {
            return false; // fe80::/10 (link-local)
        }
        return filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false;
    }

    // Título e imagem de uma página. Falha de rede devolve só o site; endereço recusado lança HttpErro.
    public function metadados(string $url): array
    {
        $host = trim((string) parse_url($url, PHP_URL_HOST), '[]');

        // YouTube: só o endpoint oEmbed fixo é consultado; o link do vídeo nunca é buscado.
        if ($this->ehYoutube($host)) {
            return $this->oembedYoutube($url);
        }
        $ip = self::ipPermitido($url, $this->resolver);
        if ($ip === null) {
            throw new HttpErro('Endereço não permitido para buscar informações.', 'url_nao_permitida', 400);
        }

        $atual = $url;
        for ($redir = 0; ; $redir++) {
            try {
                $resposta = ($this->buscarHttp)($atual, $ip);
            } catch (RuntimeException $e) {
                ($this->registrar)("links/meta: falha ao buscar $atual: " . $e->getMessage());
                return self::semMetadados($host);
            }
            $status = (int) $resposta['status'];
            if ($status >= 300 && $status < 400 && isset($resposta['location'])) {
                if ($redir >= self::MAX_REDIRECIONAMENTOS) {
                    throw new HttpErro('Muitos redirecionamentos.', 'redirecionamentos', 400);
                }
                $destino = self::absoluta($resposta['location'], $atual);
                $ip = $destino === null ? null : self::ipPermitido($destino, $this->resolver);
                if ($ip === null) {
                    throw new HttpErro('Endereço não permitido para buscar informações.', 'url_nao_permitida', 400);
                }
                $atual = $destino;
                continue;
            }
            if ($status !== 200) {
                return self::semMetadados($host);
            }
            return $this->extrairHtml((string) $resposta['corpo'], $atual, $host);
        }
    }

    private static function semMetadados(string $host): array
    {
        return ['titulo' => null, 'imagem' => null, 'site' => $host];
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
        $ip = self::ipPermitido($api, $this->resolver);
        if ($ip === null) {
            return $meta;
        }
        try {
            $resposta = ($this->buscarHttp)($api, $ip);
        } catch (RuntimeException $e) {
            ($this->registrar)('links/meta: falha no oEmbed: ' . $e->getMessage());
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
    // Formato do CURLOPT_RESOLVE: host:porta:endereço, com colchetes em endereços IPv6.
    // parse_url devolve host IPv6 com colchetes: tiramos antes para não duplicar.
    public static function pinagem(string $host, int $porta, string $ip): string
    {
        $semColchetes = trim($host, '[]');
        $hostCurl = str_contains($semColchetes, ':') ? "[$semColchetes]" : $semColchetes;
        $ipCurl = str_contains($ip, ':') ? "[$ip]" : $ip;
        return "$hostCurl:$porta:$ipCurl";
    }

    private static function buscarPadrao(string $url, string $ip): array
    {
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
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_RESOLVE => [self::pinagem($partes['host'], $porta, $ip)],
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
