import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isIPv4 } from 'node:net';
import { request } from 'node:https';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const env = process.env;

const digest = data => createHash('sha256').update(data).digest('hex');
const pkg = env.REVIEW_PACKAGE;
function adb(args, input) {
  const result = spawnSync(env.ADB || 'adb', ['-s', env.REVIEW_SERIAL, ...args], {
    input, timeout: input ? 60000 : 8000, maxBuffer: 12 * 1024 * 1024,
    stdio: ['pipe', input ? 'ignore' : 'pipe', 'ignore']
  });
  if (result.status !== 0) throw Error('Simulator unavailable');
  return result.stdout;
}
function checkPicker() {
  const screen = adb(['exec-out', 'screencap']);
  if (screen.length !== 16 + 1080*2340*4 || screen.readUInt32LE(0) !== 1080 ||
      adb(['emu','avd','name']).toString().split(/\r?\n/)[0] !== 'HushReview' ||
      !adb(['shell','dumpsys window | grep mCurrentFocus']).includes(` ${pkg}/com.tns.NativeScriptActivity`) ||
      !adb(['shell',`run-as ${pkg} sha256sum files/evenhub-installed/${env.REVIEW_APP}/package.ehpk`]).toString().startsWith(env.REVIEW_SHA256+' ') ||
      digest(screen.subarray(16+302*4320,16+830*4320)) !== env.PICKER_SHA256) throw Error('Not at empty review picker');
}
export function gestures(code) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) throw Error('Invalid handoff');
  return [...code].map(d => 'input swipe 547 1540 547 1870 180; sleep 0.26\n'.repeat(Number(d)) + 'input tap 545 1650; sleep 0.65\n').join('');
}
async function main() {
  if (!isIPv4(env.REVIEW_HOST) || !/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(env.REVIEW_HOST) ||
      !/^emulator-\d+$/.test(env.REVIEW_SERIAL) || !/^[\w.]+$/.test(pkg || '') ||
      !/^[a-z][\w]*(\.[a-z][\w]*)*\.preview$/.test(env.REVIEW_APP) ||
      ![env.REVIEW_SHA256,env.PICKER_SHA256].every(x=>/^[a-f0-9]{64}$/.test(x))) throw Error('Missing review settings');
  const ca = readFileSync(env.REVIEW_CA);
  if (digest(ca) !== env.REVIEW_CA_SHA256) throw Error('Wrong review CA');
  const post = body => new Promise((resolve,reject) => {
    const req = request({hostname:env.REVIEW_HOST, servername:'localhost', port:17845, path:'/api', method:'POST',
      ca, minVersion:'TLSv1.3', agent:false, signal:AbortSignal.timeout(5000),
      headers:{host:'localhost:17845',origin:`https://${env.REVIEW_APP}.evenhub.invalid`,'content-type':'application/json'}}, async res => {
      try {
        let text = '';
        for await (const chunk of res) { text += chunk; if (text.length > 512) throw Error(); }
        if (res.statusCode !== 200) throw Error();
        resolve(JSON.parse(text));
      } catch { reject(Error('Review refused')); }
    });
    req.on('error', reject).end(JSON.stringify(body));
  });
  const {block} = await post({op:'hello'});
  if (!block) throw Error('Missing review');
  checkPicker();
  const {publicKey,privateKey} = generateKeyPairSync('ed25519');
  console.log('PUBLIC',publicKey.export({format:'der',type:'spki'}).toString('base64'));
  const timeout = setTimeout(() => process.exit(1), 600000);
  const {value: line} = await process.stdin.iterator().next();
  clearTimeout(timeout);
  process.stdin.pause();
  if (line?.toString().trim() !== 'PAIR') return;
  checkPicker();
  const {nonce} = await post({op:'review-challenge',block});
  if (!nonce) throw Error('Review disabled');
  const signature = sign(null, Buffer.from(`hush-review-v1:${block}:${nonce}`), privateKey).toString('base64');
  const result = await post({op:'review-claim',block,signature});
  adb(['shell','-T'],gestures(result.code));
  console.log('Input complete; verify registration');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error('Handoff stopped'); process.exitCode=1; });
}
