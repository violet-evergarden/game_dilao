/**
 * Node 解析钩子：给无扩展名的相对 / 绝对 import 补上 .ts 后缀。
 * 只给 tools/ 下的开发脚本用（见 sprite-preview.mjs），游戏本身的打包由 Vite 完成。
 */
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (specifier.startsWith('.') || specifier.startsWith('/')) {
        try {
          return nextResolve(`${specifier}.ts`, context);
        } catch {
          // 保持原始错误
        }
      }
      throw err;
    }
  },
});
