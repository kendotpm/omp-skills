import { readFileSync, writeFileSync, copyFileSync, constants } from 'node:fs';
import { join } from 'node:path';

// Only run against a fresh disposable copy of the review companion.
const directory = process.argv[2];
const file = join(directory, 'companion.mjs');
const source = readFileSync(file, 'utf8');
const devices = 'const devices = recipient.devices;';
const dispatch = '(cmd, response) => recipient.handle(cmd, response)';
if (![devices, dispatch, 'review: !!queue'].every(anchor => source.split(anchor).length === 2)) {
  throw Error('Unsupported review companion; leave stock untouched');
}
const staged = source.replace(devices, `${devices}
const relay = queue && process.env.HUSH_RELAY_PUBLIC
  ? (await import('./review-relay.mjs')).reviewRelay(devices) : null;`)
  .replace(dispatch, `(cmd, response) =>
          relay && (cmd.op === 'review-challenge' || cmd.op === 'review-claim')
            ? relay(cmd, response) : recipient.handle(cmd, response)`);
copyFileSync(new URL('./review-relay.mjs', import.meta.url), join(directory, 'review-relay.mjs'), constants.COPYFILE_EXCL);
writeFileSync(file, staged);
