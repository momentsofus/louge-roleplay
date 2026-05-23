import { SiteChrome } from '@/components/SiteChrome';
import { EmptyState } from '@/components/PageBlocks';

export default function NotFound() {
  return (
    <SiteChrome>
      <section className="list-hero">
        <EmptyState title="没有找到这个页面" actionHref="/" actionLabel="回到首页">
          也许它已经被移动，或者暂时不可访问。
        </EmptyState>
      </section>
    </SiteChrome>
  );
}
