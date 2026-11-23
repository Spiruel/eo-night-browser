import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

function git(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
  }).trim();
}

async function main() {
  const remoteUrl = git(['remote', 'get-url', 'origin'], ROOT_DIR);
  const userName = git(['config', 'user.name'], ROOT_DIR) || 'NightSight Deploy';
  const userEmail =
    git(['config', 'user.email'], ROOT_DIR) || 'deploy@nightsight.local';

  await fs.writeFile(path.join(DIST_DIR, '.nojekyll'), '');

  const distGit = path.join(DIST_DIR, '.git');
  await fs.rm(distGit, { recursive: true, force: true });

  try {
    git(['init', '-b', 'gh-pages'], DIST_DIR);
    git(['config', 'user.name', userName], DIST_DIR);
    git(['config', 'user.email', userEmail], DIST_DIR);
    git(['add', '--all'], DIST_DIR);
    git(
      ['commit', '-m', 'chore(pages): deploy static NightSight bundle'],
      DIST_DIR
    );
    console.log(`Pushing static dist/ to ${remoteUrl} (gh-pages)...`);
    execFileSync(
      'git',
      ['push', '--force', remoteUrl, 'HEAD:refs/heads/gh-pages'],
      { cwd: DIST_DIR, stdio: 'inherit' }
    );
    console.log('Successfully pushed gh-pages branch.');
  } finally {
    await fs.rm(distGit, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
