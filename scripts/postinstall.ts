// node-pty ships its macOS spawn-helper without the execute bit, which makes every spawn fail with
// "posix_spawnp failed". Restore it after each install.
import { chmodSync, existsSync } from 'node:fs'

for (const arch of ['darwin-arm64', 'darwin-x64']) {
  const helper = `node_modules/node-pty/prebuilds/${arch}/spawn-helper`
  if (existsSync(helper)) chmodSync(helper, 0o755)
}
