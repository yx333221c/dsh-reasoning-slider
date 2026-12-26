# 思考强度滑块

一个 Codex 风格的 DeepSeek Harness 思考强度调节插件。滑块位于输入框工具行、紧挨模型选择器左侧，按从低到高的顺序展示当前模型实际提供的思考档位，并通过 DSH 自带的模型选择接口把选中的档位应用到当前会话。

- **跟随模型。** 档位来自所选模型的目录元数据（`model.reasoning.efforts`）：模型提供 `low / high / xhigh` 就是三档，提供五档就是五档；适配器自定义的档位 id 和名称原样显示。只有一个档位的模型显示为禁用的轨道；没有思考元数据的模型显示灰色占位。
- **会话级生效。** 修改只作用于当前会话，并遵循 DSH 自身规则：下一次模型请求使用新强度，正在进行的步骤保持开始时的强度；内置模型选择器保持同步；新会话在你改动之前显示部署保存的默认档位。
- **Codex 式手感。** 按住拖动时实时预览，松开才提交一次；方向键逐档调整，Home/End 直达两端；悬停提示说明用途；保存失败时滑块回退，显示宿主给出的原因并提供重试，同时刷新模型当前提供的档位。
- **跟随主题。** 使用 `--dsw-alias-*` 主题变量与宿主焦点环，自动适配浅色 / 深色外观和中英文界面。

English: [README.md](README.md)

## 安装

**前置条件：** DSH `0.3.0-rc.2` 或更高的 `0.3.x`（`engines.dsh` 为 `^0.3.0-rc.2`）。插件是纯 ESM：安装时无需构建，也没有运行时依赖；仓库里的 `client.js` 已可直接加载（只有维护者修改源码后才需要运行构建脚本，见 `docs/DETAIL.md`）。

### 有 DSH CLI 时

发布到 npm 后：

```sh
dsh plugin --profile <name> add @yx333221c/dsh-reasoning-slider
```

npm 发布前，或想固定源码版本：

```sh
dsh plugin --profile <name> add github:yx333221c/dsh-reasoning-slider
```

从本地检出安装（开发）：

```sh
dsh plugin --profile <name> add <path-to-checkout>
```

### 没有 CLI 时（DSH Desktop）

DSH Desktop 的 PATH 里没有 `dsh` 命令。可以手动把 bundle 装进桌面 profile：

1. 在桌面 profile 的 `package.json`（`%USERPROFILE%\.dsh\profiles\desktop\package.json`）的 `dependencies` 中加入：

   ```json
   "@yx333221c/dsh-reasoning-slider": "link:<path-to-checkout>"
   ```

   或者用打包好的 tarball：`"file:<path-to-tarball>"`。

2. 在同一个文件的 `dsh.profile.bundles` 数组中加入 `@yx333221c/dsh-reasoning-slider`。
3. 安装 profile 依赖：`pnpm install --dir "%USERPROFILE%\.dsh\profiles\desktop"`（如果你有 CLI，也可以运行 `dsh plugin --profile desktop add <path-to-checkout>`）。
4. 重启 DSH Desktop。

也可以在应用里打开 **插件 → 添加插件**，选择本地包目录；插件管理器会自动同时添加依赖和 bundle 条目。

### 卸载

```sh
dsh plugin --profile <name> remove @yx333221c/dsh-reasoning-slider
```

没有 CLI 时，从 profile 的 `package.json` 中删除该依赖和 bundle 条目，在 profile 目录运行 `pnpm install`，然后重启。

## 验证是否生效

打开任意会话，在输入框工具行的模型选择器左侧应能看到一个小控件：标签（`思考` / `Reasoning`）、带滑块与刻度的轨道，以及当前档位名称（`High`、`Extra high` 等）。拖动滑块时数值实时变化，松开即保存；模型选择器上的思考档位文字同步变为同一档位。在设置中切换语言后，标签无需刷新即随之切换。

## 限制

- 只提供当前模型实际声明的档位；DSH 暴露的是离散档位 id，没有任意强度或数值 token 预算。
- 模型没有思考元数据时显示禁用的占位提示。
- 修改在下一次模型请求时生效，不打断正在运行的步骤。
- 不可续的寻址子会话为只读。

更多细节见 [docs/DETAIL.md](docs/DETAIL.md)。

## 许可证

MIT
