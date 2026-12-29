import * as fs from 'node:fs';
import * as path from 'node:path';

// Keep the existing local sandbox owner format. Only canonical generated IDs can
// name files. Never infer ownership from a filename, project key or client fields.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const directory = () => path.resolve('data/resumes/.owners');
const ownerFile = (id: string) => path.join(directory(), id + '.json');

export function account(value: unknown): string {
  if (typeof value !== 'string' || !value || value !== value.trim()) throw new Error('请重新登录');
  return value;
}

export function claimUpload(resumeId: string, userId: string) {
  if (!uuid.test(resumeId)) throw new Error('简历编号无效');
  fs.mkdirSync(directory(), { recursive: true, mode: 0o700 });
  if (!fs.lstatSync(directory()).isDirectory()) throw new Error('归属目录无效');
  fs.writeFileSync(ownerFile(resumeId), JSON.stringify({ resumeId, userId: account(userId) }),
    { flag: 'wx', mode: 0o600 });
}

export function forgetOwner(id: string) {
  if (uuid.test(id) && fs.lstatSync(directory(), { throwIfNoEntry: false })?.isDirectory()) {
    fs.rmSync(ownerFile(id), { force: true });
  }
}

async function belongsTo(id: string, userId: string): Promise<boolean> {
  const file = ownerFile(id);
  try {
    const stat = await fs.promises.lstat(file);
    if (!stat.isFile() || stat.size > 4096 || stat.nlink !== 1) return false;
    const record = JSON.parse(await fs.promises.readFile(file, 'utf8'));
    return record?.resumeId === id && record?.userId === userId;
  } catch {
    return false;
  }
}

function hasDirectory() {
  return fs.lstatSync(directory(), { throwIfNoEntry: false })?.isDirectory();
}

export async function ownedId(id: string, userId?: string): Promise<string> {
  try {
    if (typeof id === 'string' && uuid.test(id) && hasDirectory() && await belongsTo(id, account(userId))) {
      return id;
    }
  } catch {
    // Same response for unknown, unreadable and unauthorized objects.
  }
  throw new Error('简历不可用');
}

// Scope both SQL queries before filtering and pagination. The local directory is
// authoritative for this single-instance demo, never cache across requests.
export async function ownedIds(userId?: string): Promise<string[]> {
  const owner = account(userId);
  if (!hasDirectory()) return [];
  const ids = (await fs.promises.readdir(directory()))
    .filter(name => name.endsWith('.json')).map(name => name.slice(0, -5)).filter(id => uuid.test(id));
  const allowed: string[] = [];
  for (let offset = 0; offset < ids.length; offset += 16) {
    const batch = ids.slice(offset, offset + 16);
    const checks = await Promise.all(batch.map(id => belongsTo(id, owner)));
    allowed.push(...batch.filter((_, index) => checks[index]));
  }
  return allowed;
}
