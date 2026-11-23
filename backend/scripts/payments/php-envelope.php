<?php
// Cross-language check of Kidili's envelope (integration §3.3, tracker P2.1) against the ordering
// platform's own PayloadCryptoService, unchanged. Test keys only (test/fixtures/jamii); never real ones.
//
//   php scripts/payments/php-envelope.php <ordering-backend-dir> make <public.pem> <secret> > packet.json
//       a callback packet made by PHP, as the gateway would send it (Kidili's unit test opens it)
//   php scripts/payments/php-envelope.php <ordering-backend-dir> open <private.pem> <secret> < packet.json
//       opens a packet made by Kidili (jamii-envelope.ts), checks its signature and checksum, prints the payload
//
// <ordering-backend-dir> is the ordering repo's backend folder, with its vendor/ installed (phpseclib3).

namespace {
    if ($argc < 5) {
        fwrite(STDERR, "usage: php-envelope.php <ordering-backend-dir> make|open <key.pem> <secret>\n");
        exit(2);
    }
    [, $orderingDir, $mode, $keyFile, $secret] = $argv;
    // Only phpseclib3 and its constant-time encoder, not Composer's whole autoloader: that one also
    // checks the ordering app's PHP version, which the crypto does not need.
    $prefixes = [
        'phpseclib3\\' => $orderingDir.'/vendor/phpseclib/phpseclib/phpseclib/',
        'ParagonIE\\ConstantTime\\' => $orderingDir.'/vendor/paragonie/constant_time_encoding/src/',
    ];
    spl_autoload_register(function (string $class) use ($prefixes): void {
        foreach ($prefixes as $prefix => $dir) {
            if (str_starts_with($class, $prefix)) {
                $file = $dir.str_replace('\\', '/', substr($class, strlen($prefix))).'.php';
                if (is_file($file)) require $file;
                return;
            }
        }
    });
    require $orderingDir.'/vendor/phpseclib/phpseclib/phpseclib/bootstrap.php';
}

// PayloadCryptoService reads its keys from Laravel's config() and throws this exception; both stubbed.
namespace App\Exceptions\Callback {
    if (! class_exists(CallbackDecryptionException::class)) {
        class CallbackDecryptionException extends \RuntimeException {}
    }
}

namespace {
    if (! function_exists('config')) {
        function config($key, $default = null) { return $default; }
    }
    require $GLOBALS['orderingDir'].'/app/Services/BillPaymentClient/PayloadCryptoService.php';

    $crypto = new App\Services\BillPaymentClient\PayloadCryptoService();
    $pem = file_get_contents($GLOBALS['keyFile']);
    $secret = $GLOBALS['secret'];

    if ($GLOBALS['mode'] === 'make') {
        // The gateway's enveloped shape (integration §4.6), with a non-ASCII and a slash to exercise the checksum.
        $data = [
            'Status' => 0, 'Error' => false, 'Message' => 'Malipo yamekamilika / Payment complete — asante',
            'Data' => [
                'jamiiSrvBillRef' => 'JL00AK56789A67', 'paymentRefNno' => 'PHP-REF-0001', 'resultMessage' => 'Success',
                'resultCode' => 0, 'requestRefNo' => 'KDL-2051', 'requestBillNo' => 'KDL-2051', 'merchantCode' => '55667788',
                'transactionId' => 'TX-9001', 'amount' => 21000, 'callback_url' => 'https://api.example.test/api/v1/payments/callback',
            ],
            'client_id' => 'gateway-callback-client',
            'timestamp' => 1794563372,
        ];
        $data['checksum'] = $crypto->checksum($data);
        $packet = $crypto->encryptPacket($data, $pem, 'kidili-callback-test');
        echo json_encode([
            'packet' => $packet,
            'signature' => $crypto->signature($data['client_id'], $data['timestamp'], $packet['payload'], $secret),
            'checksum' => $data['checksum'],
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)."\n";
        exit(0);
    }

    // open: { packet, signature } from Kidili on stdin.
    $in = json_decode(stream_get_contents(STDIN), true);
    $data = $crypto->decryptPacket($in['packet'], $pem);
    $signed = $crypto->verifySignature($in['packet']['payload'], $in['signature'], (string) $data['client_id'], $data['timestamp'], $secret);
    $sent = $data['checksum'];
    unset($data['checksum']);
    echo json_encode([
        'signatureOk' => $signed,
        'checksumOk' => hash_equals($crypto->checksum($data), $sent),
        'payload' => $data,
    ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)."\n";
    exit($signed ? 0 : 1);
}
