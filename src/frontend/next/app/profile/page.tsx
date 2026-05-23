import { backendGet, stripTags } from '@/lib/backend';
import { AuthenticatedShell, LoginPrompt } from '@/components/auth/AuthenticatedShell';
import { extractPage } from '@/lib/html-extract';

export default async function ProfilePage() {
  const page = await backendGet('/profile');
  if (page.loginRequired) return <LoginPrompt />;
  const parsed = extractPage(page.html);
  return (
    <AuthenticatedShell active="/profile">
      <section className="app-hero compact"><p className="section-kicker">Profile</p><h1>个人资料</h1><p>维护你的账号信息、显示偏好和联系方式。</p></section>
      <section className="page-grid">
        {parsed.forms.length ? parsed.forms.map((form, index) => (
          <form className="form-card" method={form.method} action={form.action || '/profile'} key={index} encType={form.fields.some((f) => f.type === 'file') ? 'multipart/form-data' : undefined}>
            <h2>{stripTags(form.title).slice(0, 40) || '更新资料'}</h2>
            {form.fields.map((field, i) => field.type === 'hidden' ? <input key={i} type="hidden" name={field.name} defaultValue={field.value} /> : <label key={i}><span>{field.label || field.placeholder || field.name}</span>{field.tag === 'textarea' ? <textarea className="textarea" name={field.name} defaultValue={field.value} /> : <input name={field.name} type={field.type || 'text'} defaultValue={field.value} placeholder={field.placeholder} />}</label>)}
            <button className="button" type="submit">{form.submitLabel || '保存'}</button>
          </form>
        )) : <article className="panel-card"><h2>资料</h2><p>{parsed.summary}</p></article>}
      </section>
    </AuthenticatedShell>
  );
}
