<?php
declare(strict_types=1);

// Roda o bootstrap em um processo PHP separado: responder() termina com exit.
function executarBootstrap(string $codigo, ?string $configEnv = null): string
{
    $bootstrap = var_export(realpath(__DIR__ . '/../../app/bootstrap.php'), true);
    $script = "require $bootstrap; $codigo";
    $ambiente = $configEnv === null ? null : ['ESTUDOS_CONFIG' => $configEnv] + getenv();
    $cmd = escapeshellarg(PHP_BINARY) . ' -d display_errors=1 -r ' . escapeshellarg($script);
    $descritores = [1 => ['pipe', 'w'], 2 => ['pipe', 'w']];
    $proc = proc_open($cmd, $descritores, $pipes, null, $ambiente);
    $saida = stream_get_contents($pipes[1]) . stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    proc_close($proc);
    return $saida;
}

teste('responder envia o JSON e encerra', function () {
    $saida = executarBootstrap("responder(['ok' => true, 'nome' => 'João']); echo 'NAO';");
    igual('{"ok":true,"nome":"João"}', $saida);
});

teste('erro envia envelope padrao', function () {
    $saida = executarBootstrap("erro('Nao encontrado', 'NAO_ENCONTRADO', 404); echo 'NAO';");
    igual('{"erro":{"codigo":"NAO_ENCONTRADO","mensagem":"Nao encontrado"}}', $saida);
});

teste('carrega config do arquivo indicado em ESTUDOS_CONFIG', function () {
    $arquivo = tempnam(sys_get_temp_dir(), 'cfg');
    file_put_contents($arquivo, "<?php return ['chave' => 'valor'];");
    $saida = executarBootstrap("responder(\$config);", $arquivo);
    unlink($arquivo);
    igual('{"chave":"valor"}', $saida);
});

teste('nao falha quando o config nao existe', function () {
    $saida = executarBootstrap("responder(\$config);", sys_get_temp_dir() . '/inexistente-' . uniqid() . '.php');
    igual('[]', $saida);
});
