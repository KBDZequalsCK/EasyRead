import { Theme } from './Theme';

/**
 * The same text is shown before first use and from the shelf's privacy entry.
 * The source of truth is docs/privacy-policy.md at the repository root; keep
 * the two in sync.
 */
@Component
export struct PrivacyPolicyContent {
  @Prop themeName: string = 'paper';

  @Builder
  section(title: string, body: string) {
    Column({ space: 6 }) {
      Text(title)
        .fontSize(13)
        .fontWeight(FontWeight.Medium)
        .fontColor(Theme.fg(this.themeName))
        .width('100%')
      Text(body)
        .fontSize(11)
        .lineHeight(18)
        .fontColor(Theme.muted(this.themeName))
        .width('100%')
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  build() {
    Column({ space: 16 }) {
      Column({ space: 5 }) {
        Text('EasyRead 隐私政策')
          .fontSize(21)
          .fontWeight(FontWeight.Medium)
          .fontColor(Theme.fg(this.themeName))
          .fontFamily('serif')
          .width('100%')
        Text('生效日期：2026 年 12 月 30 日 · 版本 4.0')
          .fontSize(10)
          .fontColor(Theme.muted(this.themeName))
          .width('100%')
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)

      Text('EasyRead（应用包名：com.kbdz.easyread）是一款本地电子书阅读器。本应用不提供在线书城、新闻、社交或广告服务，书籍内容由你自行导入。导入、阅读、书签、笔记、本地书库和 WebDAV 书库等全部功能均免费使用，不包含应用内购买、订阅或授权码。我们重视你的隐私，本政策说明本应用如何处理你的信息。')
        .fontSize(11)
        .lineHeight(18)
        .fontColor(Theme.fg(this.themeName))
        .width('100%')

      Text('本应用不提供、不销售任何书籍内容，也不进行内容推荐。你应确保导入的书籍来源合法；书籍内容的版权与责任由你或相应权利人承担。')
        .fontSize(11)
        .lineHeight(18)
        .fontColor(Theme.fg(this.themeName))
        .width('100%')

      this.section('1. 我们处理哪些信息',
        '· 你导入的书籍、封面、阅读进度、书签、笔记和阅读设置：保存在应用沙箱内，用于书架展示、续读、搜索和排版。\n' +
        '· 你选择的文件或文件夹授权：用于导入书籍，以及在重启后继续读取你授权的目录。\n' +
        '· WebDAV 同步信息（仅在你主动配置时）：服务器地址、账号、应用密码或令牌、随机生成的同步设备标识，以及同步所需的书籍文件、阅读进度和书籍元数据。书签、笔记和阅读设置仅保存在本机，不会上传。这些数据只发送到你填写的 WebDAV 服务器，不经过开发者服务器。')

      this.section('2. 费用与账号',
        '· 本应用的全部功能免费开放，不提供应用内购买、订阅、付费解锁或授权码，也不需要注册或登录任何账号。\n' +
        '· 本应用不接入支付 SDK，不接触你的银行卡号、支付密码或任何支付账号信息。')

      this.section('3. 权限说明',
        '各平台申请的权限不同，下表按平台列出。\n\n' +
        'macOS\n' +
        '· 不申请任何辅助功能、通讯录或位置权限。\n' +
        '· 读取「文件与文件夹」授权：用于导入书籍，以及在重启后继续读取你授权的目录。\n' +
        '· 访问钥匙串（EasyRead.ZenReaderWebDAV.v3）：仅在你配置 WebDAV 后保存应用密码。密码只用于向你填写的服务器发起认证，不会离开本机。\n' +
        '· 通过 Apple Events 响应「打开」请求：用于 Finder 里双击书籍直接打开。\n\n' +
        'Windows\n' +
        '· 不申请管理员权限。\n' +
        '· 访问你选择的文件夹：用于导入书籍和读取你授权的目录。\n' +
        '· WebDAV 应用密码：保存在操作系统的凭据存储中，只用于向你填写的服务器发起认证。\n\n' +
        'HarmonyOS\n' +
        '· ohos.permission.INTERNET：用于连接你填写的 WebDAV 服务器并同步书籍与阅读进度。除此之外不会主动联网。\n' +
        '· ohos.permission.FILE_ACCESS_PERSIST：用于保留你通过系统文件选择器授权的文件或文件夹访问权限，避免每次重启都重新选择。\n' +
        '· 本应用只通过系统文件选择器访问你主动选择的文件，不扫描整个存储空间。\n\n' +
        'Android\n' +
        '· android.permission.INTERNET：用于连接你填写的 WebDAV 服务器并同步书籍与阅读进度。除此之外不会主动联网。\n' +
        '· 通过系统文件选择器（SAF）访问你主动选择的文件，不申请存储空间的全盘读取权限，也不扫描整个存储空间。')

      this.section('4. 存储、同步与删除',
        '· 导入的书籍会复制到应用沙箱；关联文件夹时只读取你授权的目录。原始文件不会被修改。\n' +
        '· 书籍、阅读进度、书签、笔记和设置保存在应用沙箱；卸载应用会删除应用内数据。\n' +
        '· WebDAV 账号信息保存在本应用本地配置中，仅用于向你填写的服务器发起认证。建议使用可撤销的应用密码或令牌，并可随时在设置中清除。\n' +
        '· 在你配置 WebDAV 后，若自动同步处于开启状态，应用会按设定自动同步；你可以随时关闭自动同步。同步传输使用 HTTPS（仅本机调试允许 HTTP）。云端数据的保存、备份和删除还受你的 WebDAV 服务商政策约束。\n' +
        '· 只有你在书架菜单中选择“从云端删除并移出书架”时，应用才会写入云端删除快照，并删除该书在 WebDAV 上的文件；“移出书架”或“删除本地副本”不会删除云端原始文件。')

      this.section('5. 共享、委托处理与第三方 SDK',
        '· 本应用不向开发者出售、出租你的个人信息，也不为广告、营销或分析目的向任何第三方共享。\n' +
        '· 本应用未集成广告、统计、推送、社交或支付 SDK，也没有开发者服务器。\n' +
        '· 只有你主动配置并触发同步时，数据才会传输到你指定的 WebDAV 服务商；该服务商对你的数据有自己的隐私政策。')

      this.section('6. 你的权利',
        '· 你可以在书架中移出或删除书籍，在阅读器中删除书签和笔记，在 WebDAV 设置中清除配置。\n' +
        '· 卸载应用或清除应用数据可以删除应用沙箱中的全部本地数据。\n' +
        '· 云端副本请在对应的 WebDAV 服务中管理；本应用不会在你未操作的情况下删除云端原始文件。')

      this.section('7. 未成年人保护',
        '本应用是阅读工具，不提供面向未成年人的内容服务，也不包含付费功能。未成年人应在监护人指导下使用；本应用不主动收集未成年人的个人信息。')

      this.section('8. 政策更新',
        '本政策更新时，我们会在应用内展示新版本；如涉及重大变化，会再次征得你的同意。当前版本为 4.0，生效日期为 2026 年 12 月 30 日。\n' +
        '版本 4.0 相对 3.0 的变化：新增 Windows 与 Android 的权限说明，并合并原 HarmonyOS 专属政策。')

      this.section('9. 联系我们',
        '开发者：kbdz（个人开发者）\n' +
        '问题反馈与隐私相关请求：https://github.com/KBDZequalsCK/EasyRead/issues')

      Text('本应用不收集 IMEI、OAID 等广告标识，也不读取 ODID 或其他设备标识；不进行用户画像、统计分析或广告投放。')
        .fontSize(10)
        .lineHeight(16)
        .fontColor(Theme.muted(this.themeName))
        .width('100%')
        .padding({ top: 2 })
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }
}