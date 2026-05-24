import Link from 'next/link';
import { backendAction } from '@/lib/routes';
import { redirect } from 'next/navigation';
import { adminNav, type AdminForm, type AdminPageConfig, type AdminSection } from '@/lib/admin';

function LoginPrompt(): never {
  redirect('/login');
}


function AdminNav() {
  return (
    <nav className="admin-subnav" aria-label="管理导航">
      {adminNav.map((item) => <Link key={item.href} href={item.href}>{item.title}</Link>)}
    </nav>
  );
}

function SectionCard({ item }: { item: AdminSection }) {
  return (
    <article className="feature-card admin-card">
      <h2>{item.title}</h2>
      <p>{item.description}</p>
      <Link className="button button--small button--ghost" href={item.href}>{item.cta || '打开'}</Link>
    </article>
  );
}

function Field({ item }: { item: AdminForm['fields'][number] }) {
  if (item.type === 'textarea') {
    return <label>{item.label}<textarea className="textarea" name={item.name} placeholder={item.placeholder} required={item.required} defaultValue={item.value} /></label>;
  }
  if (item.options?.length) {
    return <label>{item.label}<select name={item.name} required={item.required} defaultValue={item.value}>{item.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
  }
  return <label>{item.label}<input name={item.name} type={item.type || 'text'} placeholder={item.placeholder} required={item.required} defaultValue={item.value} /></label>;
}

function FormCard({ form }: { form: AdminForm }) {
  return (
    <form className={`form-card ${form.danger ? 'danger-card' : ''}`} action={form.action} method={form.method || 'post'} encType={form.enctype}>
      <h2>{form.title}</h2>
      {form.description ? <p className="form-note">{form.description}</p> : null}
      {Object.entries(form.hidden || {}).map(([name, value]) => value === undefined || value === null ? null : <input key={name} type="hidden" name={name} value={String(value)} />)}
      {form.fields.map((item) => <Field key={item.name} item={item} />)}
      <button className="button" type="submit">{form.submit}</button>
    </form>
  );
}

export default function AdminChrome({ config, accessOk = true, children }: { config: AdminPageConfig; accessOk?: boolean; children?: React.ReactNode }) {
  if (!accessOk) return <LoginPrompt />;
  return (
    <main className="page-shell admin-shell">
      <nav className="topbar">
        <Link className="brand" href="/admin"><span className="brand__mark">管</span><span>楼阁管理</span></Link>
        <div className="topbar__links"><Link href="/">首页</Link><Link href="/characters/public">公开角色</Link><form action={backendAction('/logout')} method="post"><button className="button button--small" type="submit">退出</button></form></div>
      </nav>
      <AdminNav />
      <section className="list-hero admin-hero-block">
        <p className="eyebrow">{config.eyebrow || '管理员后台'}</p>
        <h1>{config.title}</h1>
        <p className="hero__lead">{config.description}</p>
      </section>
      {children}
      {config.sections?.length ? <section className="admin-grid">{config.sections.map((item) => <SectionCard key={item.href} item={item} />)}</section> : null}
      {config.forms?.length ? <section className="page-grid">{config.forms.map((form) => <FormCard key={`${form.title}-${form.action}`} form={form} />)}</section> : null}
      {config.tips?.length ? <section className="empty-state"><h2>操作提示</h2>{config.tips.map((tip) => <p key={tip}>{tip}</p>)}</section> : null}
    </main>
  );
}
