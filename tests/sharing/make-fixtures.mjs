// Genera claves de API de Oracle de prueba (no valen para nada real): clave privada, pública, el
// texto de configuración que pega el usuario y el keyId que espera el emulador.
//   fixtures/        la cuenta principal (bucket ns/musica)
//   fixtures/otra/   una segunda cuenta de Oracle (bucket ns2/otro), para probar varias claves
import crypto from 'node:crypto';
import fs from 'node:fs';

function make(dir, user, tenancy) {
  fs.mkdirSync(dir, { recursive: true });
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const der = publicKey.export({ type: 'spki', format: 'der' });
  const fingerprint = crypto.createHash('md5').update(der).digest('hex').match(/../g).join(':');
  fs.writeFileSync(new URL('key.pem', dir), privateKey.export({ type: 'pkcs1', format: 'pem' }));
  fs.writeFileSync(new URL('pub.pem', dir), publicKey.export({ type: 'spki', format: 'pem' }));
  fs.writeFileSync(new URL('keyid.txt', dir), `${tenancy}/${user}/${fingerprint}\n`);
  fs.writeFileSync(new URL('config.txt', dir), `[DEFAULT]\nuser=${user}\nfingerprint=${fingerprint}\ntenancy=${tenancy}\nregion=eu-madrid-1\nkey_file=<path to your private keyfile> # TODO\n`);
}
make(new URL('./fixtures/', import.meta.url), 'ocid1.user.oc1..aaaaprueba', 'ocid1.tenancy.oc1..aaaaprueba');
make(new URL('./fixtures/otra/', import.meta.url), 'ocid1.user.oc1..aaaaotra', 'ocid1.tenancy.oc1..aaaaotra');
console.log('Claves de prueba en tests/sharing/fixtures/ (y la segunda cuenta en fixtures/otra/)');
