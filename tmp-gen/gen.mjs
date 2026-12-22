import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [repo, framesFile, maxCalls, outDir] = process.argv.slice(2);
const key = execFileSync('security', ['find-generic-password', '-s', 'AI_GATEWAY_API_KEY', '-w']).toString().trim();
const frames = JSON.parse(readFileSync(framesFile, 'utf8'));
const ref = (path) => `data:image/jpeg;base64,${readFileSync(join(repo, 'images', path)).toString('base64')}`;
const refs = [ref('standing-military-press/0.jpg'), ref('superman/0.jpg')];

const prompt = (action) =>
  `Use the two reference photos only for the room, light, camera and photo style. Same small training room: bright red painted walls, silver steel squat racks with black weight plates along the wall, beige wall at the far side, a honey-coloured wooden lifting platform set into black rubber flooring, even soft studio light, camera at waist height, horizontal 3:2 frame, whole body in frame and centred. Any machine or equipment named below stands in this same red room. Do not copy the people in the references. New photo of one athletic man in his late twenties, short dark hair, plain black sleeveless shirt, black shorts, grey training shoes: ${action}. Realistic photograph, anatomically correct, no text, no logos, no watermark.`;

let calls = 0;
for (const [id, actions] of Object.entries(frames)) {
  for (const [n, action] of actions.entries()) {
    const out = join(outDir, id, `${n}.jpg`);
    if (existsSync(out) && !process.env.REDO?.split(',').includes(`${id}/${n}`)) continue;
    if (calls >= Number(maxCalls)) { console.error(`Stopped at the cap of ${maxCalls} calls`); process.exit(1); }
    calls += 1;
    const response = await fetch('https://ai-gateway.vercel.sh/v1/images/edits', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'bytedance/seedream-5.5',
        prompt: prompt(action),
        images: refs.map((image_url) => ({ image_url })),
        size: '1536x1024',
        n: 1,
        watermark: false,
        providerOptions: { bytedance: { watermark: false } },
      }),
    });
    if (!response.ok) { console.error(id, n, response.status, await response.text()); continue; }
    const [image] = (await response.json()).data;
    const bytes = image.b64_json
      ? Buffer.from(image.b64_json, 'base64')
      : Buffer.from(await (await fetch(image.url)).arrayBuffer());
    mkdirSync(join(outDir, id), { recursive: true });
    const raw = `${out}.raw`;
    writeFileSync(raw, bytes);
    execFileSync('sips', ['-s', 'format', 'jpeg', '-z', '567', '850', raw, '--out', out], { stdio: 'ignore' });
    execFileSync('rm', [raw]);
    console.log(`${calls} ${id}/${n}.jpg`);
  }
}
console.log(`Done: ${calls} calls`);
