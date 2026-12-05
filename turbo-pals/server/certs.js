// Self-signed HTTPS certificate management.
// Phone browsers only expose motion sensors (DeviceOrientation) in a secure context,
// so the controller page is served over HTTPS on the LAN. The certificate is generated
// once and cached in ./.certs so phones only have to accept it the first time.
import fs from 'node:fs';
import path from 'node:path';
import selfsigned from 'selfsigned';

export async function loadOrCreateCert(dir, ips) {
  const keyFile = path.join(dir, 'key.pem');
  const certFile = path.join(dir, 'cert.pem');
  const metaFile = path.join(dir, 'meta.json');
  const wanted = [...ips].sort().join(',');
  try {
    const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
    if (meta.ips === wanted && new Date(meta.expires) > new Date(Date.now() + 86400e3)) {
      return { key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) };
    }
  } catch { /* regenerate */ }

  const notBeforeDate = new Date(Date.now() - 86400e3);
  const notAfterDate = new Date(Date.now() + 365 * 86400e3);
  const altNames = [
    { type: 2, value: 'localhost' },
    ...ips.map((ip) => ({ type: 7, ip })),
  ];
  const pems = await selfsigned.generate([{ name: 'commonName', value: 'turbo-pals.local' }], {
    keySize: 2048,
    algorithm: 'sha256',
    notBeforeDate,
    notAfterDate,
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      { name: 'subjectAltName', altNames },
    ],
  });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(keyFile, pems.private);
  fs.writeFileSync(certFile, pems.cert);
  fs.writeFileSync(metaFile, JSON.stringify({ ips: wanted, expires: notAfterDate.toISOString() }));
  return { key: pems.private, cert: pems.cert };
}
