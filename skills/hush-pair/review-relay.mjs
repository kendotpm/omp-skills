import { createPublicKey, randomUUID, verify } from 'node:crypto';

export function reviewRelay(devices, env = process.env) {
  const peer = env.HUSH_PEER;
  const tailnet = /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/;
  if (!env.HUSH_REVIEW_PCM || env.HUSH_DNS !== 'localhost' || env.HUSH_GEDO_SYNTHETIC_AI_CONSENT ||
      !tailnet.test(peer) || !tailnet.test(env.HUSH_BIND) || peer === env.HUSH_BIND ||
      !env.HUSH_RELAY_PUBLIC || !devices.block) return null;
  const key = createPublicKey({key: Buffer.from(env.HUSH_RELAY_PUBLIC, 'base64'), format: 'der', type: 'spki'});
  if (key.asymmetricKeyType !== 'ed25519') throw Error('Review key required');
  const deadline = Date.now() + 600_000;
  const nonce = randomUUID();
  let used = false;
  return (cmd, response) => {
    const denied = {error: 'Review handoff unavailable'};
    if (response.socket?.remoteAddress !== peer || !response.socket.encrypted ||
        used || Date.now() >= deadline || cmd.block !== devices.block) return denied;
    if (cmd.op === 'review-challenge') return {nonce};
    if (cmd.op !== 'review-claim' || typeof cmd.signature !== 'string' || cmd.signature.length !== 88) return denied;
    const message = Buffer.from(`hush-review-v1:${devices.block}:${nonce}`);
    if (!verify(null, message, key, Buffer.from(cmd.signature, 'base64'))) return denied;
    used = true;
    return {code: devices.issue()};
  };
}
