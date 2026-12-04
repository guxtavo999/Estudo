<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/Links.php';

// Busca falsa: devolve respostas prontas sem tocar na rede.
function buscaFalsa(array $respostas): callable
{
    return function (string $url, ?string $ip = null) use ($respostas): array {
        if (!isset($respostas[$url])) {
            throw new RuntimeException("URL inesperada na busca falsa: $url");
        }
        return $respostas[$url];
    };
}

// Resolvedor falso: host -> endereços. Host fora do mapa não resolve (nada de DNS nos testes).
function resolvedorFalso(array $mapa): callable
{
    return fn(string $host): array => $mapa[$host] ?? [];
}

const LINKS_PAGINA = 'https://93.184.216.34/artigo';

teste('enderecoPermitido recusa loopback, privado, link-local, file e ftp', function () {
    foreach (['http://127.0.0.1', 'http://10.0.0.5', 'http://169.254.169.254', 'file:///etc/passwd', 'ftp://x'] as $url) {
        igual(false, Links::enderecoPermitido($url), "deveria recusar $url");
    }
});

teste('enderecoPermitido aceita https publico', function () {
    verdadeiro(Links::enderecoPermitido('https://developer.mozilla.org'), 'MDN deveria ser permitido');
});

teste('metadados le og:title do HTML', function () {
    $html = '<html><head><meta property="og:title" content="MDN"></head><body></body></html>';
    $links = new Links(buscaFalsa([LINKS_PAGINA => ['status' => 200, 'corpo' => $html]]));
    $meta = $links->metadados(LINKS_PAGINA);
    igual('MDN', $meta['titulo']);
    igual('93.184.216.34', $meta['site']);
});

teste('metadados decodifica entidades, tira tags e corta titulo em 300 caracteres', function () {
    $longo = str_repeat('a', 400);
    $html = '<title>Caf&eacute; &amp; <b>chá</b> ' . $longo . '</title>';
    $links = new Links(buscaFalsa([LINKS_PAGINA => ['status' => 200, 'corpo' => $html]]));
    $titulo = $links->metadados(LINKS_PAGINA)['titulo'];
    verdadeiro(str_starts_with($titulo, 'Café & chá aaa'), 'entidades e tags: ' . $titulo);
    verdadeiro(mb_strlen($titulo) <= 300, 'titulo longo');
});

teste('metadados devolve imagem og:image absoluta e recusa relativa invalida', function () {
    $html = '<meta content="/capa.png" property="og:image"><meta property="og:title" content="X">';
    $links = new Links(buscaFalsa([LINKS_PAGINA => ['status' => 200, 'corpo' => $html]]));
    igual('https://93.184.216.34/capa.png', $links->metadados(LINKS_PAGINA)['imagem']);

    $js = '<meta property="og:image" content="javascript:alert(1)">';
    $links = new Links(buscaFalsa([LINKS_PAGINA => ['status' => 200, 'corpo' => $js]]));
    igual(null, $links->metadados(LINKS_PAGINA)['imagem']);
});

teste('metadados usa oEmbed para links do YouTube', function () {
    $oembed = 'https://www.youtube.com/oembed?url=' . rawurlencode('https://youtu.be/abc123') . '&format=json';
    $json = json_encode(['title' => 'Flexbox em 20 minutos', 'thumbnail_url' => 'https://i.ytimg.com/vi/abc123/hqdefault.jpg']);
    $links = new Links(
        buscaFalsa([$oembed => ['status' => 200, 'corpo' => $json]]),
        resolvedorFalso(['www.youtube.com' => ['142.250.0.1']]),
    );
    $meta = $links->metadados('https://youtu.be/abc123');
    igual('Flexbox em 20 minutos', $meta['titulo']);
    igual('https://i.ytimg.com/vi/abc123/hqdefault.jpg', $meta['imagem']);
    igual('YouTube', $meta['site']);
    verdadeiro(!array_key_exists('duracao_s', $meta) || $meta['duracao_s'] === null, 'duracao desconhecida');
});

teste('metadados recusa redirecionamento para endereco privado', function () {
    $links = new Links(buscaFalsa([
        LINKS_PAGINA => ['status' => 302, 'corpo' => '', 'location' => 'http://127.0.0.1/admin'],
    ]));
    lanca(HttpErro::class, fn() => $links->metadados(LINKS_PAGINA));
});

teste('metadados segue no maximo 3 redirecionamentos', function () {
    $respostas = [];
    $atual = LINKS_PAGINA;
    for ($i = 1; $i <= 4; $i++) {
        $proximo = "https://93.184.216.34/passo$i";
        $respostas[$atual] = ['status' => 301, 'corpo' => '', 'location' => $proximo];
        $atual = $proximo;
    }
    $links = new Links(buscaFalsa($respostas));
    lanca(HttpErro::class, fn() => $links->metadados(LINKS_PAGINA));
});

teste('metadados recusa url fora de http e https', function () {
    $links = new Links(buscaFalsa([]));
    lanca(HttpErro::class, fn() => $links->metadados('file:///etc/passwd'));
});

teste('enderecoPermitido recusa IPv6 de loopback, nao especificado, link-local e mapeado', function () {
    foreach (['http://[::1]/', 'http://[::]/', 'http://[::ffff:127.0.0.1]/', 'http://[fe80::1]/', 'https://[fd00::1]/', 'https://[::ffff:10.0.0.5]/'] as $url) {
        igual(false, Links::enderecoPermitido($url), "deveria recusar $url");
    }
});

teste('enderecoPermitido recusa host cujo registro AAAA e privado', function () {
    $resolver = resolvedorFalso(['dual.teste.invalid' => ['2606:4700:4700::1111', 'fd00::1']]);
    igual(false, Links::enderecoPermitido('https://dual.teste.invalid/', $resolver), 'um endereço privado basta para recusar');
});

teste('enderecoPermitido aceita host so com enderecos publicos (A e AAAA)', function () {
    $resolver = resolvedorFalso(['publico.teste.invalid' => ['93.184.216.34', '2606:4700:4700::1111']]);
    verdadeiro(Links::enderecoPermitido('https://publico.teste.invalid/', $resolver), 'deveria permitir');
});

teste('enderecoPermitido recusa usuario e senha na URL', function () {
    igual(false, Links::enderecoPermitido('https://user:senha@93.184.216.34/'), 'userinfo');
});

teste('enderecoPermitido recusa IPv4 em forma numerica ou hexadecimal', function () {
    foreach (['http://2130706433', 'http://0x7f000001', 'http://0177.0.0.1'] as $url) {
        igual(false, Links::enderecoPermitido($url), "deveria recusar $url");
    }
});

teste('metadados recusa redirecionamento relativo para 127.0.0.1 com lancamento de HttpErro', function () {
    $links = new Links(buscaFalsa([
        LINKS_PAGINA => ['status' => 302, 'corpo' => '', 'location' => '//127.0.0.1/x'],
    ]));
    lanca(HttpErro::class, fn() => $links->metadados(LINKS_PAGINA));
});

teste('metadados: excecao da busca em um salto de redirecionamento vira nulos, nao erro', function () {
    $registrado = [];
    $links = new Links(function (string $url, ?string $ip = null): array {
        if ($url === LINKS_PAGINA) {
            return ['status' => 302, 'corpo' => '', 'location' => 'https://93.184.216.34/outro'];
        }
        throw new RuntimeException('falha de rede simulada');
    }, null, function (string $mensagem) use (&$registrado): bool {
        $registrado[] = $mensagem;
        return true;
    });
    $meta = $links->metadados(LINKS_PAGINA);
    igual(null, $meta['titulo']);
    igual(null, $meta['imagem']);
    igual('93.184.216.34', $meta['site']);
    igual(1, count($registrado), 'a falha deve ser registrada');
    verdadeiro(str_contains($registrado[0], 'falha de rede simulada'), 'mensagem registrada');
});

teste('pinagem: IPv6 literal sem colchetes duplicados, host com IPv6 e host com IPv4', function () {
    igual('[2606:4700::1]:443:[2606:4700::1]', Links::pinagem('[2606:4700::1]', 443, '2606:4700::1'), 'literal IPv6');
    igual('[2606:4700::1]:443:[2606:4700::1]', Links::pinagem('2606:4700::1', 443, '2606:4700::1'), 'literal sem colchetes');
    igual('exemplo.teste:443:[2606:4700::1]', Links::pinagem('exemplo.teste', 443, '2606:4700::1'), 'host pinado a IPv6');
    igual('exemplo.teste:80:93.184.216.34', Links::pinagem('exemplo.teste', 80, '93.184.216.34'), 'host pinado a IPv4');
});

teste('metadados: URL com IPv6 publico literal chega a busca com o IP pinado', function () {
    $ipRecebido = null;
    $links = new Links(function (string $url, ?string $ip = null) use (&$ipRecebido): array {
        $ipRecebido = $ip;
        return ['status' => 200, 'corpo' => '<title>IPv6</title>'];
    });
    $meta = $links->metadados('https://[2606:4700:4700::1111]/');
    igual('2606:4700:4700::1111', $ipRecebido, 'IP pinado');
    igual('IPv6', $meta['titulo']);
    igual('2606:4700:4700::1111', $meta['site'], 'site sem colchetes');
});

teste('metadados: a busca recebe o IP ja validado para fixar a conexao', function () {
    $ipRecebido = null;
    $links = new Links(function (string $url, ?string $ip = null) use (&$ipRecebido): array {
        $ipRecebido = $ip;
        return ['status' => 200, 'corpo' => '<title>X</title>'];
    }, resolvedorFalso(['pagina.teste.invalid' => ['93.184.216.34']]));
    $links->metadados('https://pagina.teste.invalid/');
    igual('93.184.216.34', $ipRecebido, 'IP pinado');
});

teste('enderecoPermitido recusa a faixa CGNAT 100.64.0.0/10 e aceita fora dela', function () {
    foreach (['http://100.64.0.1/', 'http://100.100.100.100/', 'http://100.127.255.255/'] as $url) {
        igual(false, Links::enderecoPermitido($url), "deveria recusar $url");
    }
    foreach (['http://100.63.255.255/', 'http://100.128.0.1/'] as $url) {
        igual(true, Links::enderecoPermitido($url), "deveria aceitar $url");
    }
    igual(false, Links::enderecoPermitido('http://[::ffff:100.64.0.1]/'), 'IPv4 CGNAT mapeado em IPv6');
});
