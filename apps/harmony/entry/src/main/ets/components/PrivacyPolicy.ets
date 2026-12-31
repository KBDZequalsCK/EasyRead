import { Theme } from './Theme';
import {
  PRIVACY_POLICY_EFFECTIVE_DATE,
  PRIVACY_POLICY_MARKDOWN,
  PRIVACY_POLICY_VERSION
} from './PrivacyPolicyText.generated';
import {
  parsePrivacyMarkdown,
  PolicyBlock,
  policyBodyBlocks,
  policyTitle
} from './PrivacyPolicyParser';

const ALL_BLOCKS: PolicyBlock[] = parsePrivacyMarkdown(PRIVACY_POLICY_MARKDOWN);
const BODY_BLOCKS: PolicyBlock[] = policyBodyBlocks(ALL_BLOCKS);

/**
 * Same text before first use and from the shelf's privacy entry, rendered from
 * the generated docs/privacy-policy.md resource rather than duplicated copy.
 */
@Component
export struct PrivacyPolicyContent {
  @Prop themeName: string = 'paper';

  private policyTitle(): string {
    return policyTitle(ALL_BLOCKS);
  }

  private metaLine(): string {
    return '生效日期：' + PRIVACY_POLICY_EFFECTIVE_DATE + ' · 版本 ' + PRIVACY_POLICY_VERSION;
  }

  @Builder
  blockView(block: PolicyBlock) {
    if (block.kind === 'h2') {
      Text(block.text)
        .fontSize(13)
        .fontWeight(FontWeight.Medium)
        .fontColor(Theme.fg(this.themeName))
        .width('100%')
        .padding({ top: 6 })
    } else if (block.kind === 'h3') {
      Text(block.text)
        .fontSize(12)
        .fontWeight(FontWeight.Medium)
        .fontColor(Theme.fg(this.themeName))
        .width('100%')
        .padding({ top: 4 })
    } else if (block.kind === 'li') {
      Text('· ' + block.text)
        .fontSize(11)
        .lineHeight(18)
        .fontColor(Theme.muted(this.themeName))
        .width('100%')
    } else if (block.kind === 'hr') {
      Divider()
        .color(Theme.line(this.themeName))
        .width('100%')
        .margin({ top: 4, bottom: 4 })
    } else {
      Text(block.text)
        .fontSize(block.text.indexOf('本应用不收集 IMEI') === 0 ? 10 : 11)
        .lineHeight(block.text.indexOf('本应用不收集 IMEI') === 0 ? 16 : 18)
        .fontColor(block.text.indexOf('本应用不收集 IMEI') === 0
          ? Theme.muted(this.themeName) : Theme.fg(this.themeName))
        .width('100%')
    }
  }

  build() {
    Column({ space: 10 }) {
      Column({ space: 5 }) {
        Text(this.policyTitle())
          .fontSize(21)
          .fontWeight(FontWeight.Medium)
          .fontColor(Theme.fg(this.themeName))
          .fontFamily('serif')
          .width('100%')
        Text(this.metaLine())
          .fontSize(10)
          .fontColor(Theme.muted(this.themeName))
          .width('100%')
      }
      .width('100%')
      .alignItems(HorizontalAlign.Start)
      .margin({ bottom: 4 })

      ForEach(BODY_BLOCKS, (block: PolicyBlock, index: number): void => {
        this.blockView(block)
      }, (block: PolicyBlock, index: number): string => block.kind + ':' + index)
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }
}
