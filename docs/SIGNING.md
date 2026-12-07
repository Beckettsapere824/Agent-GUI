# Signing Linux release artifacts

AgentPanel releases are **unsigned by default**. The release workflow can add minisign, GPG, or both to the verified Linux deb, rpm, and AppImage assets. Signing is optional and requires no Apple or Windows certificates. macOS and Windows experimental artifacts remain unsigned.

Signatures authenticate the release assets; they do not replace the Linux build and smoke gate.

## Artifacts

When signing is configured, the Linux release asset set contains:

- `.deb`, `.rpm`, and `.AppImage`
- `.minisig` for each asset when minisign is configured
- `.asc` for each asset when GPG is configured
- `SHA256SUMS` covering the assets and signatures

The workflow signs copies of the bundles after the Linux smoke check and before creating the draft release.

## Option A — minisign

### Generate a key

Install minisign, then generate a password-protected key pair on a trusted machine:

```bash
minisign -G -p agent-gui-minisign.pub -s agent-gui-minisign.key
```

Store the private key offline. Do not commit either key file. Publish the public key with the release notes or another trusted channel, and record its fingerprint in the release evidence.

### GitHub secrets

Add these repository secrets under **Settings → Secrets and variables → Actions**:

| Secret | Value |
| --- | --- |
| `MINISIGN_SECRET_KEY` | Full contents of `agent-gui-minisign.key` |
| `MINISIGN_PASSWORD` | Password used to encrypt the private key |

Both must be present. If either is absent, the minisign step is skipped.

### Verify

```bash
minisign -V \
  -m AgentPanel_0.2.0-pre.1_amd64.AppImage \
  -p agent-gui-minisign.pub
```

Use the actual downloaded asset filename.

## Option B — GPG

### Generate a key

Install GnuPG and generate a release-signing key on a trusted machine:

```bash
gpg --full-generate-key
```

Choose a signing-capable RSA or EdDSA key, add a passphrase, and keep the private key offline. Export the secret key in ASCII-armored form:

```bash
gpg --armor --export-secret-keys YOUR_KEY_ID > agent-gui-release-private.asc
gpg --armor --export YOUR_KEY_ID > agent-gui-release-public.asc
```

Do not commit the private export. Publish the public key with the release notes or another trusted channel.

### GitHub secrets

| Secret | Value |
| --- | --- |
| `GPG_PRIVATE_KEY` | Full ASCII-armored secret key export |
| `GPG_PASSPHRASE` | Passphrase for that key |

Both must be present. The workflow imports the key into a temporary GnuPG home and signs with the first imported secret key. If either secret is absent, the GPG step is skipped.

### Verify

Import the trusted public key, then verify a detached signature:

```bash
gpg --import agent-gui-release-public.asc
gpg --verify AgentPanel_0.2.0-pre.1_amd64.AppImage.asc \
  AgentPanel_0.2.0-pre.1_amd64.AppImage
```

## Verify checksums

From the directory containing the downloaded assets:

```bash
sha256sum -c SHA256SUMS
```

A checksum detects corruption. Use the minisign or GPG check to establish authenticity.

## Rotation

1. Generate a new key on a trusted machine and verify a test signature before changing secrets.
2. Add the new private key and passphrase to GitHub secrets. Keep the old public key available so older releases remain verifiable.
3. Cut a new release with the new key. Record the new fingerprint in the release evidence.
4. Verify the new assets with the new public key and confirm older assets still verify with their original public key.
5. Remove the old private-key secrets after the new release is verified.

For GPG, publish a revocation certificate if the old key is compromised and mark affected releases in their notes. For minisign, publish the replacement public key and identify the compromised fingerprint. Do not silently replace assets on an already-published release; issue a new release and explain the rotation.

## Operational rules

- Never place private keys in the repository, workflow logs, release notes, or issue comments.
- Limit access to repository secrets and review Actions access regularly.
- A missing secret produces an unsigned build; it must not fail the release.
- A configured but malformed key must fail the Linux signing gate before a draft is created.
- Signing secrets are release credentials. Store backups offline and keep the public verification path independent of GitHub.
