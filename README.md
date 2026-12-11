# 拾码 · Shima QR

一款在本机识别二维码的免费 Chrome 扩展。点开工具栏图标，就能从当前网页的可见画面中读出网址；也支持共享窗口、图片与摄像头。

![拾码在 Chrome 中识别两个网址](docs/store/popup.png)

## 四种扫描方式

| 来源 | 使用方法 |
| --- | --- |
| 网页 | 打开工具栏弹窗即开始识别。滚动到另一个二维码后点「重新扫描」。 |
| 屏幕 | 在独立窗口选择要共享的标签页、窗口或屏幕，读取一帧后结束共享。 |
| 图片 | 选择、拖入或粘贴图片。网页模式也支持粘贴截图。 |
| 相机 | 授权后将二维码放入取景画面。识别成功即释放设备，也可手动停止或切换摄像头。 |

点击 HTTP 或 HTTPS 结果在新标签页打开。复制按钮保留二维码原文，普通文本也可以复制。

**试扫**　打开[示例二维码](docs/demo-qr.png)，让二维码完整显示，再从工具栏打开拾码。预期结果为 `https://www.iana.org/domains`。

## 右键识别网页图片

在需要使用的网站打开拾码，勾选 **在本站右键图片时显示二维码原文** 并允许访问。右键二维码图片，展开 Chrome 原生菜单里的 **拾码**。首行显示二维码原文。如果是一个 HTTP 或 HTTPS 网址，点击这一行即可在新标签页打开。下方的 **复制二维码内容** 会复制完整原文。

![Chrome 原生右键菜单中的二维码原文](docs/store/image-preview.png)

拾码在本机预读标为二维码的图片，以及鼠标移到的图片。若第一次右键时图片刚加载，稍候重新展开即可。Chrome 会缩短过长的菜单标题，「复制二维码内容」保留完整原文。未开启的网站、无法预读的跨域图片或浏览器无法精确匹配的图片地址仍可使用「复制二维码内容」。

## 安装

**推荐：[从 Chrome 应用商店安装拾码](https://chromewebstore.google.com/detail/%E6%8B%BE%E7%A0%81/ipkomdojlfflbaglalhckjhnhjnjljbc)**（Chrome 116 或更新版本，无需开启开发者模式）。

### 手动安装（开发与测试）

从 Releases 下载扩展 ZIP 并解压，或克隆此仓库。在 Chrome 中打开 `chrome://extensions`，开启「开发者模式」，点「加载已解压的扩展程序」。使用 ZIP 时选择解压后的文件夹，使用仓库时选择 `extension/`。

## 开发与打包

Manifest V3、原生 JavaScript 和本地 WebAssembly 解码器。扩展目录可直接加载。修改后在 Chrome 扩展管理页刷新，再从工具栏打开。

```sh
python3 scripts/package.py dist/shima-qr.zip
```

[隐私说明](docs/privacy.md) · [使用问题与反馈](https://github.com/60ke/shima-qr/issues) · [第三方组件](docs/licenses.md)

拾码的原创代码采用 [MIT 许可证](LICENSE)。商店发布包包含扩展运行所需的脚本、字体、图像和解码器。
