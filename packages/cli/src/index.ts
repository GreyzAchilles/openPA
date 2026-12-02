#!/usr/bin/env node
/**
 * @openpa/cli —— 内核调试工具（Node 适配器 + 事件流打印）。
 * 观察只出不进：只订阅 ObservableEventStream，不反读内核内部结构。
 * 用法：pnpm cli [-- --persona persona.example.json --engine echo --data .openpa --session cli]
 */
import { createInterface } from 'node:readline';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  AgentKernel,
  EchoEngine,
  EXAMPLE_PERSONA,
  validatePersonaConfig,
} from '@openpa/core';
import type { EngineBinding, KernelEvent, ModelAdapter, PersonaConfig } from '@openpa/core';
import {
  FileStorage,
  InMemoryVectorIndex,
  MockDeviceCapabilityAdapter,
  SystemClock,
  TokenDanceModel,
} from '@openpa/adapters';

interface CliArgs {
  persona?: string;
  engine: string;
  model?: string;
  data: string;
  session: string;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { engine: 'echo', data: '.openpa', session: 'cli' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = (): string => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`missing value for ${a}`);
      return v;
    };
    if (a === '--persona') args.persona = next();
    else if (a === '--engine') args.engine = next();
    else if (a === '--model') args.model = next();
    else if (a === '--data') args.data = next();
    else if (a === '--session') args.session = next();
    else if (a === '--help' || a === '-h') {
      console.log('openpa CLI: --persona <path> --engine echo|tokendance --model <id> --data <dir> --session <id>');
      process.exit(0);
    } else throw new Error(`unknown argument: ${a}`);
  }
  return args;
}

async function loadPersona(path?: string): Promise<PersonaConfig> {
  if (!path) return EXAMPLE_PERSONA;
  const json = JSON.parse(await readFile(resolve(path), 'utf8')) as unknown;
  return validatePersonaConfig(json);
}

function makeModel(engine: string, modelId?: string): ModelAdapter {
  if (engine === 'echo') return new EchoEngine();
  if (engine === 'tokendance') {
    if (!modelId) throw new Error('--model <id> required for tokendance engine (ADR-004: modelId 在 EngineBinding 指定)');
    return new TokenDanceModel({ modelId });
  }
  throw new Error(`unknown engine: ${engine}`);
}

/** CLI 无真机：Mock 设备能力给演示数据（明确标注 mock）。 */
function makeMockDevice(): MockDeviceCapabilityAdapter {
  return new MockDeviceCapabilityAdapter({
    onInvoke: (call) => {
      if (call.name === 'calendar.read') {
        return {
          ok: true,
          result: { events: [{ title: '[mock] 示例日程', start: '09:00', end: '10:00', location: '会议室' }] },
        };
      }
      if (call.name === 'alarm.create') {
        const hour = Number(call.arguments.hour ?? 8);
        const minute = Number(call.arguments.minute ?? 0);
        return {
          ok: true,
          result: { scheduledAt: Date.now() + 86_400_000, label: `[mock] ${hour}:${String(minute).padStart(2, '0')} ${String(call.arguments.message ?? '')}` },
        };
      }
      return { ok: false, error: { code: 'capability_not_found', message: call.name } };
    },
  });
}

function formatEvent(e: KernelEvent): string {
  return `[${e.type}] ${JSON.stringify(e.payload)}`;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  let persona = await loadPersona(args.persona);
  let engineId = args.engine;
  let showEvents = false;

  const storage = new FileStorage(resolve(args.data));
  const clock = new SystemClock();

  const buildKernel = async (): Promise<AgentKernel> => {
    const binding: EngineBinding = { engineId, modelId: args.model };
    const kernel = new AgentKernel({
      storage,
      model: makeModel(engineId, args.model),
      clock,
      vector: new InMemoryVectorIndex(),
      device: makeMockDevice(),
      persona,
      binding,
      sessionId: args.session,
    });
    kernel.events.subscribe((e) => {
      if (showEvents) console.log(formatEvent(e));
      else if (e.type === 'notice') console.log(`（提示）${e.payload.message}`);
      else if (e.type === 'error') console.log(`（错误）${e.payload.code}: ${e.payload.message}`);
    });
    await kernel.start();
    return kernel;
  };

  let kernel = await buildKernel();
  console.log(`openPA CLI ｜ persona=${persona.displayName}(${persona.id}) engine=${engineId} session=${args.session}`);
  console.log('输入消息对话；/help 查看命令。观察只经事件流（/events 开关）。');

  const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: 'openpa> ' });
  rl.prompt();
  // 串行处理输入行：管道输入时 stdin EOF 先于异步 run() 完成，close 立即 process.exit 会吞掉回复。
  // close 时先 drain 在途 turn 再退出（冒烟实测修复）。
  let pending: Promise<void> = Promise.resolve();
  // 管道输入时 EOF 会先关闭 readline：此后 prompt() 抛 ERR_USE_AFTER_CLOSE，需守卫。
  let rlClosed = false;
  const safePrompt = (): void => {
    if (!rlClosed) rl.prompt();
  };
  rl.on('line', (line) => {
    pending = pending.then(async () => {
      const text = line.trim();
      if (text.length === 0) {
        safePrompt();
        return;
      }
      try {
        if (text === '/quit' || text === '/exit') {
          rl.close();
          return;
        }
        if (text === '/help') {
          console.log('/events 开关事件流打印 ｜ /engine echo|tokendance 换引擎（人格不变）｜ /persona <path> 换人格 ｜ /quit');
        } else if (text === '/events') {
          showEvents = !showEvents;
          console.log(`事件流打印：${showEvents ? '开' : '关'}`);
        } else if (text.startsWith('/engine ')) {
          engineId = text.slice('/engine '.length).trim();
          kernel = await buildKernel();
          console.log(`引擎已切换为 ${engineId}（人格与记忆不变 —— 招牌二）。`);
        } else if (text.startsWith('/persona ')) {
          persona = await loadPersona(text.slice('/persona '.length).trim());
          kernel = await buildKernel();
          console.log(`人格已切换为 ${persona.displayName}(${persona.id})。`);
        } else if (text.startsWith('/')) {
          console.log(`未知命令：${text}（/help）`);
        } else {
          const reply = await kernel.run(text);
          console.log(reply);
        }
      } catch (err) {
        console.error(`错误：${err instanceof Error ? err.message : String(err)}`);
      }
      safePrompt();
    });
  });
  rl.on('close', () => {
    rlClosed = true;
    void pending.then(
      () => {
        console.log('bye');
        process.exit(0);
      },
      (err) => {
        console.error(err instanceof Error ? err.message : String(err));
        console.log('bye');
        process.exit(1);
      },
    );
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
