# Test keys only

RSA key pairs made for the payment tests (`jamii-envelope.spec.ts`, `jamii-gateway.provider.spec.ts`,
`gateway-stand-in.ts`) and `php-callback.json`, a callback packet made by the ordering platform's PHP
with `callback-test-public.pem` (`scripts/payments/php-envelope.php`). They protect nothing and are
known to everyone who reads this repository: never configure them anywhere. Kidili's real callback key
is made on the host with `npm run payments:callback-key` and never committed.
