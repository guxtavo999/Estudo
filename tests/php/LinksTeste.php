<?php
declare(strict_types=1);

require_once __DIR__ . '/../../app/Links.php';

// Busca falsa: devolve respostas prontas sem tocar na rede.
function buscaFalsa(array $respostas): callable
{
    return function (string $url) use ($respostas): array {
        if (!isset($respostas[$url])) {
            throw new RuntimeException("URL inesperada na busca falsa: $url");
        }
        return $respostas[$url];
    };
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
    $links = new Links(buscaFalsa([$oembed => ['status' => 200, 'corpo' => $json]]));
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
