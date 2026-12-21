// Prompt hooks invalidate earlier intent. Only task:start arms a single reminder.
// Never store prompt text or perform a network request or Git write from a hook.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function hook(client, phase, input) {
  const cursor = client === 'cursor';
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  const marker = join(git('rev-parse', '--absolute-git-dir'), 'photowrench-turn.json');
  const id = cursor ? input.conversation_id : input.session_id;
  const session = id ? client + '/' + id : null;
  if (phase === 'prompt') {
    writeFileSync(marker, JSON.stringify({ session }));
    return cursor ? { continue: true } : {};
  }
  const turn = JSON.parse(readFileSync(marker, 'utf8'));
  if (!session || turn.session !== session || !turn.branch || turn.used) return {};
  writeFileSync(marker, JSON.stringify({ used: true }));
  if (input.stop_hook_active || input.loop_count || input.permission_mode === 'plan' ||
      (cursor && input.status !== 'completed') || git('branch', '--show-current') !== turn.branch) return {};
  const reason = 'Check the latest user request. Only if implementation and submission are still requested and unblocked, inspect npm run task:check and finish the reviewed submission. Stop on pause, uncertainty or a blocker.';
  return cursor ? { followup_message: reason } : { decision: 'block', reason };
}

try {
  console.log(JSON.stringify(hook(process.argv[2], process.argv[3], JSON.parse(readFileSync(0, 'utf8')))));
} catch {
  // Missing state, unavailable Git or a read-only checkout must never block a conversation.
  console.log('{}');
}
